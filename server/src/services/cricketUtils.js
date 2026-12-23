export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"];

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  const completedOvers = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completedOvers}.${remainder}`;
}

export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return "0.00";
  }
  return ((totalRuns * 6) / legalBalls).toFixed(2);
}

export function calculateRequiredRunRate(runsNeeded, ballsRemaining) {
  if (runsNeeded <= 0) {
    return "0.00";
  }
  if (!ballsRemaining || ballsRemaining <= 0) {
    return "0.00";
  }
  return ((runsNeeded * 6) / ballsRemaining).toFixed(2);
}

export function getBucketForRuns(runs) {
  const safeRuns = Number(runs) || 0;
  if (safeRuns <= 5) return "0-5";
  if (safeRuns <= 10) return "6-10";
  return "11+";
}

export function scorePredictionBucket(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  const predIndex = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIndex = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (predIndex === -1 || actualIndex === -1) {
    return { actualBucket, points: 0, outcome: "miss" };
  }

  const distance = Math.abs(predIndex - actualIndex);
  if (distance === 0) {
    return { actualBucket, points: 10, outcome: "exact" };
  }
  if (distance === 1) {
    return { actualBucket, points: 3, outcome: "adjacent" };
  }
  return { actualBucket, points: 0, outcome: "miss" };
}

/**
 * Determine which (innings, over) can currently be predicted for the active game.
 */
export function getPredictTarget(match, currentGameBalls = []) {
  if (!match) {
    return { innings: 1, over: 1, locked: true, reason: "Match unavailable" };
  }

  if (match.status === "completed") {
    return {
      innings: match.innings || 2,
      over: match.maxOvers,
      locked: true,
      reason: "Game finished — next game starts in seconds",
    };
  }

  const activeInnings = match.innings;
  const inn = activeInnings === 1 ? match.innings1 : match.innings2;
  const activeOver = Math.min(
    match.maxOvers,
    Math.floor((inn?.legalBalls || 0) / 6) + 1
  );

  const hasStartedActiveOver = currentGameBalls.some(
    (b) => b.innings === activeInnings && b.over === activeOver
  );

  if (!hasStartedActiveOver) {
    return {
      innings: activeInnings,
      over: activeOver,
      locked: false,
      reason: `Over ${activeOver} open until its first delivery`,
    };
  }

  if (activeOver < match.maxOvers) {
    return {
      innings: activeInnings,
      over: activeOver + 1,
      locked: false,
      reason: `Over ${activeOver} is live — predict Over ${activeOver + 1}`,
    };
  }

  if (activeInnings === 1) {
    return {
      innings: 2,
      over: 1,
      locked: false,
      reason: "Innings 1 final over in progress — predict Innings 2 Over 1",
    };
  }

  return {
    innings: 2,
    over: match.maxOvers,
    locked: true,
    reason: "Final over of the match is locked",
  };
}

/**
 * Compute grounded batting, bowling, over-by-over, top-scorer (including ties),
 * and highlight statistics strictly from saved Ball records.
 */
export function computeMatchStatsFromBalls(match, balls = []) {
  const sortedBalls = [...balls].sort((a, b) => a.seq - b.seq);
  const inningsMap = {
    1: {
      innings: 1,
      battingTeam: match?.innings1?.battingTeamName || match?.teamA?.name || "Team A",
      battingShort: match?.innings1?.battingTeamShort || match?.teamA?.shortName || "TMA",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, total: 0 },
      batters: new Map(),
      bowlers: new Map(),
      overs: new Map(),
    },
    2: {
      innings: 2,
      battingTeam: match?.innings2?.battingTeamName || match?.teamB?.name || "Team B",
      battingShort: match?.innings2?.battingTeamShort || match?.teamB?.shortName || "TMB",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, total: 0 },
      batters: new Map(),
      bowlers: new Map(),
      overs: new Map(),
    },
  };

  for (const ball of sortedBalls) {
    const bucket = inningsMap[ball.innings];
    if (!bucket) continue;

    // Historical chat can refer to a game with a different batting order.
    if (ball.battingTeamShort) bucket.battingShort = ball.battingTeamShort;
    bucket.totalRuns += ball.runs;
    if (ball.isLegal) bucket.legalBalls += 1;
    if (ball.isWicket) bucket.wickets += 1;
    if (ball.extraType === "wide") {
      bucket.extras.wides += ball.extraRuns;
      bucket.extras.total += ball.extraRuns;
    } else if (ball.extraType === "noball") {
      bucket.extras.noBalls += ball.extraRuns;
      bucket.extras.total += ball.extraRuns;
    }

    // Batter stats (calculated strictly from saved balls)
    if (!bucket.batters.has(ball.batterName)) {
      bucket.batters.set(ball.batterName, {
        name: ball.batterName,
        innings: ball.innings,
        team: bucket.battingShort,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
      });
    }
    const batter = bucket.batters.get(ball.batterName);
    batter.runs += ball.batterRuns;
    if (ball.extraType !== "wide") {
      batter.balls += 1;
    }
    if (ball.batterRuns === 4) batter.fours += 1;
    if (ball.batterRuns === 6) batter.sixes += 1;
    if (ball.isWicket && (!ball.dismissedBatter || ball.dismissedBatter === ball.batterName)) {
      batter.isOut = true;
    }

    // Bowler stats
    if (!bucket.bowlers.has(ball.bowlerName)) {
      bucket.bowlers.set(ball.bowlerName, {
        name: ball.bowlerName,
        innings: ball.innings,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
      });
    }
    const bowler = bucket.bowlers.get(ball.bowlerName);
    bowler.runsConceded += ball.runs;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.isWicket) bowler.wickets += 1;

    // Per-over stats
    if (!bucket.overs.has(ball.over)) {
      bucket.overs.set(ball.over, {
        innings: ball.innings,
        over: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        deliveries: 0,
        fours: 0,
        sixes: 0,
        bowlerName: ball.bowlerName,
      });
    }
    const overStat = bucket.overs.get(ball.over);
    overStat.runs += ball.runs;
    overStat.deliveries += 1;
    if (ball.isLegal) overStat.legalBalls += 1;
    if (ball.isWicket) overStat.wickets += 1;
    if (ball.batterRuns === 4) overStat.fours += 1;
    if (ball.batterRuns === 6) overStat.sixes += 1;
  }

  const allBatters = [];
  const allBowlers = [];
  const allOvers = [];

  for (const innNum of [1, 2]) {
    const b = inningsMap[innNum];
    for (const st of b.batters.values()) allBatters.push(st);
    for (const bw of b.bowlers.values()) allBowlers.push(bw);
    for (const ov of b.overs.values()) {
      allOvers.push({
        ...ov,
        completed: ov.legalBalls >= 6,
      });
    }
  }

  allOvers.sort((a, b) => a.innings - b.innings || a.over - b.over);

  // Top scorer calculation across saved balls (handles ties cleanly!)
  // If a batter somehow appeared in only one team's innings, entries are distinct per (innings, name).
  const maxBatterRuns = allBatters.reduce((max, b) => Math.max(max, b.runs), -1);
  const topScorers =
    maxBatterRuns >= 0
      ? allBatters
          .filter((b) => b.runs === maxBatterRuns)
          .sort((a, b) => a.balls - b.balls || a.name.localeCompare(b.name))
      : [];

  const completedOvers = allOvers.filter((o) => o.completed);
  const lastCompletedOver =
    completedOvers.length > 0 ? completedOvers[completedOvers.length - 1] : null;

  const maxWickets = allBowlers.reduce((max, b) => Math.max(max, b.wickets), 0);
  const topBowlers =
    maxWickets > 0
      ? allBowlers
          .filter((b) => b.wickets === maxWickets)
          .sort((a, b) => a.runsConceded - b.runsConceded)
      : [];

  const totalFours = allBatters.reduce((sum, b) => sum + b.fours, 0);
  const totalSixes = allBatters.reduce((sum, b) => sum + b.sixes, 0);

  return {
    totalDeliveries: sortedBalls.length,
    latestBall: sortedBalls.length > 0 ? sortedBalls[sortedBalls.length - 1] : null,
    innings1: {
      totalRuns: inningsMap[1].totalRuns,
      wickets: inningsMap[1].wickets,
      legalBalls: inningsMap[1].legalBalls,
      overs: formatOvers(inningsMap[1].legalBalls),
      runRate: calculateRunRate(inningsMap[1].totalRuns, inningsMap[1].legalBalls),
      extras: inningsMap[1].extras,
      batters: [...inningsMap[1].batters.values()],
      bowlers: [...inningsMap[1].bowlers.values()],
    },
    innings2: {
      totalRuns: inningsMap[2].totalRuns,
      wickets: inningsMap[2].wickets,
      legalBalls: inningsMap[2].legalBalls,
      overs: formatOvers(inningsMap[2].legalBalls),
      runRate: calculateRunRate(inningsMap[2].totalRuns, inningsMap[2].legalBalls),
      extras: inningsMap[2].extras,
      batters: [...inningsMap[2].batters.values()],
      bowlers: [...inningsMap[2].bowlers.values()],
    },
    allBatters,
    allBowlers,
    allOvers,
    completedOvers,
    lastCompletedOver,
    topScorers,
    isTopScorerTie: topScorers.length > 1,
    topBowlers,
    boundaries: { fours: totalFours, sixes: totalSixes },
  };
}

/**
 * Compute three data-backed highlights for a specific innings from saved balls.
 */
export function buildInningsHighlights(match, balls, inningsNumber) {
  const innBalls = balls.filter((b) => b.innings === inningsNumber);
  if (innBalls.length === 0) return [];

  const stats = computeMatchStatsFromBalls(match, innBalls);
  const innStats = inningsNumber === 1 ? stats.innings1 : stats.innings2;
  const highlights = [];

  // 1. Top scorer (tie-aware)
  if (innStats.batters.length > 0) {
    const maxRuns = innStats.batters.reduce((m, b) => Math.max(m, b.runs), 0);
    const leaders = innStats.batters.filter((b) => b.runs === maxRuns);
    if (leaders.length === 1) {
      const top = leaders[0];
      highlights.push(
        `Top scorer: ${top.name} made ${top.runs} off ${top.balls} balls (${top.fours}x4, ${top.sixes}x6).`
      );
    } else {
      const names = leaders.map((l) => `${l.name} (${l.runs} off ${l.balls}b)`).join(" & ");
      highlights.push(`Joint top scorers: ${names} with ${maxRuns} runs each.`);
    }
  }

  // 2. Highest-scoring over & boundaries
  const innOvers = stats.allOvers.filter((o) => o.innings === inningsNumber);
  if (innOvers.length > 0) {
    const bestOver = [...innOvers].sort((a, b) => b.runs - a.runs || a.over - b.over)[0];
    const fours = innStats.batters.reduce((s, b) => s + b.fours, 0);
    const sixes = innStats.batters.reduce((s, b) => s + b.sixes, 0);
    highlights.push(
      `Biggest over: Over ${bestOver.over} yielded ${bestOver.runs} runs (${fours} fours, ${sixes} sixes in the innings).`
    );
  }

  // 3. Best bowler / extras impact
  if (innStats.bowlers.length > 0) {
    const sortedBowlers = [...innStats.bowlers].sort(
      (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
    );
    const best = sortedBowlers[0];
    highlights.push(
      `Leading bowler: ${best.name} finished with ${best.wickets}/${best.runsConceded} in ${formatOvers(best.legalBalls)} overs.`
    );
  }

  return highlights.slice(0, 3);
}

/**
 * Build the frontend-ready match snapshot from Match doc + current game balls.
 */
export function buildMatchSnapshot(match, currentGameBalls = []) {
  const activeInnKey = match.innings === 1 ? "innings1" : "innings2";
  const activeInn = match[activeInnKey];
  const currentOver = Math.min(
    match.maxOvers,
    Math.floor((activeInn.legalBalls || 0) / 6) + 1
  );

  const currentOverBalls = currentGameBalls
    .filter((b) => b.innings === match.innings && b.over === currentOver)
    .sort((a, b) => a.seq - b.seq);

  const runsNeeded =
    match.innings === 2 && match.target != null
      ? Math.max(0, match.target - activeInn.totalRuns)
      : null;
  const ballsRemaining =
    match.innings === 2
      ? Math.max(0, match.maxOvers * 6 - activeInn.legalBalls)
      : null;

  const strikerObj =
    activeInn.batters.find((b) => b.name === match.strikerName) || null;
  const nonStrikerObj =
    activeInn.batters.find((b) => b.name === match.nonStrikerName) || null;
  const currentBowlerObj =
    activeInn.bowlers.find((b) => b.name === match.currentBowlerName) || null;

  const innings1Completed =
    match.innings === 2 || match.status === "completed";
  const innings2Completed = match.status === "completed" && match.innings === 2;
  const computedStats = computeMatchStatsFromBalls(match, currentGameBalls);

  function formatBatters(batters = []) {
    return batters.map((b) => {
      const plain = b.toObject?.() ?? b;
      return {
        ...plain,
        strikeRate:
          plain.balls > 0 ? ((plain.runs * 100) / plain.balls).toFixed(1) : "0.0",
      };
    });
  }

  function formatBowlers(bowlers = []) {
    return bowlers
      .filter((b) => b.legalBalls > 0 || b.runsConceded > 0 || b.wickets > 0 || b.name === match.currentBowlerName)
      .map((b) => {
        const plain = b.toObject?.() ?? b;
        return {
          ...plain,
          overs: formatOvers(plain.legalBalls),
          economy:
            plain.legalBalls > 0
              ? ((plain.runsConceded * 6) / plain.legalBalls).toFixed(2)
              : "0.00",
        };
      });
  }

  return {
    id: match.matchId,
    matchId: match.matchId,
    title: match.title,
    venue: match.venue,
    format: match.format,
    maxOvers: match.maxOvers,
    maxWickets: match.maxWickets,
    currentGameId: match.currentGameId,
    gameNumber: match.gameNumber,
    latestSeq: match.latestSeq,
    status: match.status,
    innings: match.innings,
    target: match.target,
    resultText: match.resultText,
    teamA: {
      name: match.teamA.name,
      shortName: match.teamA.shortName,
      squad: match.teamA.squad,
    },
    teamB: {
      name: match.teamB.name,
      shortName: match.teamB.shortName,
      squad: match.teamB.squad,
    },
    innings1: {
      battingTeamName: match.innings1.battingTeamName,
      battingTeamShort: match.innings1.battingTeamShort,
      bowlingTeamName: match.innings1.bowlingTeamName,
      bowlingTeamShort: match.innings1.bowlingTeamShort,
      totalRuns: match.innings1.totalRuns,
      wickets: match.innings1.wickets,
      legalBalls: match.innings1.legalBalls,
      overs: formatOvers(match.innings1.legalBalls),
      runRate: calculateRunRate(match.innings1.totalRuns, match.innings1.legalBalls),
      extras: match.innings1.extras,
      batters: formatBatters(match.innings1.batters),
      bowlers: formatBowlers(match.innings1.bowlers),
    },
    innings2: {
      battingTeamName: match.innings2.battingTeamName,
      battingTeamShort: match.innings2.battingTeamShort,
      bowlingTeamName: match.innings2.bowlingTeamName,
      bowlingTeamShort: match.innings2.bowlingTeamShort,
      totalRuns: match.innings2.totalRuns,
      wickets: match.innings2.wickets,
      legalBalls: match.innings2.legalBalls,
      overs: formatOvers(match.innings2.legalBalls),
      runRate: calculateRunRate(match.innings2.totalRuns, match.innings2.legalBalls),
      extras: match.innings2.extras,
      batters: formatBatters(match.innings2.batters),
      bowlers: formatBowlers(match.innings2.bowlers),
    },
    currentScore: {
      battingTeamName: activeInn.battingTeamName,
      battingTeamShort: activeInn.battingTeamShort,
      bowlingTeamName: activeInn.bowlingTeamName,
      bowlingTeamShort: activeInn.bowlingTeamShort,
      totalRuns: activeInn.totalRuns,
      wickets: activeInn.wickets,
      legalBalls: activeInn.legalBalls,
      overs: formatOvers(activeInn.legalBalls),
      runRate: calculateRunRate(activeInn.totalRuns, activeInn.legalBalls),
      extras: activeInn.extras,
    },
    chase:
      match.innings === 2 && match.target != null
        ? {
            target: match.target,
            runsNeeded,
            ballsRemaining,
            requiredRunRate: calculateRequiredRunRate(
              runsNeeded,
              ballsRemaining
            ),
          }
        : null,
    strikerName: match.strikerName,
    nonStrikerName: match.nonStrikerName,
    currentBowlerName: match.currentBowlerName,
    currentBatters: [strikerObj, nonStrikerObj].filter(Boolean),
    currentBowler: currentBowlerObj
      ? {
          ...currentBowlerObj.toObject?.() ?? currentBowlerObj,
          overs: formatOvers(currentBowlerObj.legalBalls),
        }
      : null,
    currentOver,
    currentOverBalls,
    overByOver: computedStats.allOvers,
    predictTarget: getPredictTarget(match, currentGameBalls),
    innings1Highlights: innings1Completed
      ? buildInningsHighlights(match, currentGameBalls, 1)
      : [],
    innings2Highlights: innings2Completed
      ? buildInningsHighlights(match, currentGameBalls, 2)
      : [],
  };
}
