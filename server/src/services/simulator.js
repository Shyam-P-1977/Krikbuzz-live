import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import LeaderboardEntry from "../models/LeaderboardEntry.js";
import {
  buildMatchSnapshot,
  formatOvers,
  scorePredictionBucket,
} from "./cricketUtils.js";
import { generateBallCommentary } from "./ai.js";
import { realtimeBus } from "./pubsub.js";

const DEFAULT_TEAM_A = {
  name: "Mumbai Mavericks",
  shortName: "MUM",
  squad: [
    "Rohit Verma",
    "Ishan Nair",
    "Surya Kulkarni",
    "Tilak Desai",
    "Hardik Joshi",
    "Tim Patel",
    "Nehal Rao",
    "Piyush Menon",
    "Jasprit Iyer",
    "Akash Kapoor",
    "Arjun Gill",
  ],
  bowlers: [
    "Jasprit Iyer",
    "Hardik Joshi",
    "Akash Kapoor",
    "Piyush Menon",
    "Arjun Gill",
  ],
};

const DEFAULT_TEAM_B = {
  name: "Bengaluru Strikers",
  shortName: "BLR",
  squad: [
    "Virat Sharma",
    "Faf Bhatia",
    "Rajat Shetty",
    "Glenn Malhotra",
    "Dinesh Reddy",
    "Mahipal Bose",
    "Swapnil Sen",
    "Karan Kaul",
    "Mohammed Das",
    "Yash Thakur",
    "Reece Chawla",
  ],
  bowlers: [
    "Mohammed Das",
    "Yash Thakur",
    "Reece Chawla",
    "Swapnil Sen",
    "Karan Kaul",
  ],
};

const MAX_OVERS = 5;
const MAX_WICKETS = 10;
const POST_GAME_WAIT_TICKS = 3;

function createInningsState(battingTeam, bowlingTeam) {
  return {
    battingTeamName: battingTeam.name,
    battingTeamShort: battingTeam.shortName,
    bowlingTeamName: bowlingTeam.name,
    bowlingTeamShort: bowlingTeam.shortName,
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0 },
    batters: [
      {
        name: battingTeam.squad[0],
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: "",
      },
      {
        name: battingTeam.squad[1],
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: "",
      },
    ],
    bowlers: bowlingTeam.bowlers.map((name) => ({
      name,
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
    })),
    nextBatterIndex: 2,
    bowlerIndex: 0,
  };
}

function buildFreshGameFields(gameNumber, latestSeq) {
  const teamABatsFirst = gameNumber % 2 === 1;
  const firstBat = teamABatsFirst ? DEFAULT_TEAM_A : DEFAULT_TEAM_B;
  const firstBowl = teamABatsFirst ? DEFAULT_TEAM_B : DEFAULT_TEAM_A;

  return {
    matchId: "demo",
    title: `${DEFAULT_TEAM_A.name} vs ${DEFAULT_TEAM_B.name}`,
    venue: "Wankhede Virtual Arena",
    format: "T5",
    maxOvers: MAX_OVERS,
    maxWickets: MAX_WICKETS,
    currentGameId: `demo-g${gameNumber}`,
    gameNumber,
    latestSeq,
    status: "live",
    innings: 1,
    target: null,
    resultText: "",
    postGameTicks: 0,
    teamA: DEFAULT_TEAM_A,
    teamB: DEFAULT_TEAM_B,
    innings1: createInningsState(firstBat, firstBowl),
    innings2: createInningsState(firstBowl, firstBat),
    strikerName: firstBat.squad[0],
    nonStrikerName: firstBat.squad[1],
    currentBowlerName: firstBowl.bowlers[0],
  };
}

function pickRandomOutcome(isChasing, runsNeeded, ballsLeft) {
  const roll = Math.random();
  // Slightly aggressive batting in T5 format
  if (roll < 0.06) {
    return { extraType: "wide", batterRuns: 0, extraRuns: 1, isWicket: false };
  }
  if (roll < 0.09) {
    const nbBatter = Math.random() < 0.3 ? 4 : Math.random() < 0.6 ? 1 : 0;
    return {
      extraType: "noball",
      batterRuns: nbBatter,
      extraRuns: 1,
      isWicket: false,
    };
  }
  if (roll < 0.165) {
    const wicketTypes = ["bowled", "caught at deep midwicket", "lbw", "caught behind"];
    return {
      extraType: "none",
      batterRuns: 0,
      extraRuns: 0,
      isWicket: true,
      wicketType: wicketTypes[Math.floor(Math.random() * wicketTypes.length)],
    };
  }

  const reqRateBoost =
    isChasing && ballsLeft > 0 && runsNeeded / ballsLeft > 1.8 ? 0.06 : 0;
  const r = Math.random();
  if (r < 0.23 - reqRateBoost * 0.5) {
    return { extraType: "none", batterRuns: 0, extraRuns: 0, isWicket: false };
  }
  if (r < 0.56) {
    return { extraType: "none", batterRuns: 1, extraRuns: 0, isWicket: false };
  }
  if (r < 0.72) {
    return { extraType: "none", batterRuns: 2, extraRuns: 0, isWicket: false };
  }
  if (r < 0.75) {
    return { extraType: "none", batterRuns: 3, extraRuns: 0, isWicket: false };
  }
  if (r < 0.9 - reqRateBoost * 0.5) {
    return { extraType: "none", batterRuns: 4, extraRuns: 0, isWicket: false };
  }
  return { extraType: "none", batterRuns: 6, extraRuns: 0, isWicket: false };
}

function buildDeliverySummary(ball) {
  if (ball.isWicket) {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, OUT (${ball.wicketType})!`;
  }
  if (ball.extraType === "wide") {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, Wide (+1)`;
  }
  if (ball.extraType === "noball") {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, No-ball + ${ball.batterRuns} run(s)`;
  }
  if (ball.batterRuns === 6) {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, SIX!`;
  }
  if (ball.batterRuns === 4) {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, FOUR!`;
  }
  if (ball.batterRuns === 0) {
    return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, dot ball`;
  }
  return `${ball.overDisplay} — ${ball.bowlerName} to ${ball.batterName}, ${ball.batterRuns} run${ball.batterRuns > 1 ? "s" : ""}`;
}

export async function getLeaderboardPayload(matchId, currentUserId = null) {
  const entries = await LeaderboardEntry.find({ matchId })
    .sort({ points: -1, exactHits: -1, updatedAt: 1, _id: 1 })
    .lean();

  const ranked = entries.map((entry, idx) => ({
    rank: idx + 1,
    userId: entry.userId.toString(),
    userName: entry.userName,
    points: entry.points,
    predictionsCount: entry.predictionsCount,
    exactHits: entry.exactHits,
    adjacentHits: entry.adjacentHits,
  }));

  const currentUserEntry = currentUserId
    ? ranked.find((e) => e.userId === currentUserId.toString()) || null
    : null;

  return {
    leaderboard: ranked,
    currentUserRank: currentUserEntry ? currentUserEntry.rank : null,
    currentUserEntry,
  };
}

/**
 * Settle predictions for a completed (or innings-ending) over atomically so points apply once.
 */
export async function settleOverPredictions(matchId, gameId, innings, over) {
  const overBalls = await Ball.find({ matchId, gameId, innings, over }).lean();
  if (overBalls.length === 0) return false;

  const overRuns = overBalls.reduce((sum, b) => sum + b.runs, 0);
  const unsettled = await Prediction.find({
    matchId,
    gameId,
    innings,
    over,
    settled: false,
  });

  if (unsettled.length === 0) return false;

  let settledAny = false;
  for (const pred of unsettled) {
    const { actualBucket, points, outcome } = scorePredictionBucket(
      pred.bucket,
      overRuns
    );

    const updated = await Prediction.findOneAndUpdate(
      { _id: pred._id, settled: false },
      {
        $set: {
          settled: true,
          actualRuns: overRuns,
          actualBucket,
          pointsAwarded: points,
          settledAt: new Date(),
        },
      },
      { new: true }
    );

    if (updated) {
      settledAny = true;
      await LeaderboardEntry.findOneAndUpdate(
        { matchId, userId: pred.userId },
        {
          $set: { userName: pred.userName },
          $inc: {
            points,
            predictionsCount: 1,
            exactHits: outcome === "exact" ? 1 : 0,
            adjacentHits: outcome === "adjacent" ? 1 : 0,
          },
        },
        { upsert: true, new: true }
      );
    }
  }

  if (settledAny) {
    const lbPayload = await getLeaderboardPayload(matchId);
    await realtimeBus.publish({
      type: "leaderboard",
      matchId,
      gameId,
      innings,
      over,
      actualRuns: overRuns,
      ...lbPayload,
    });
  }

  return settledAny;
}

class MatchSimulator {
  constructor() {
    this.timer = null;
    this.stepChain = Promise.resolve();
    this.running = false;
  }

  async ensureDemoMatch() {
    let match = await Match.findOne({ matchId: "demo" });
    const latestBall = await Ball.findOne({ matchId: "demo" })
      .sort({ seq: -1 })
      .lean();
    const maxBallSeq = latestBall?.seq || 0;

    if (!match) {
      match = await Match.create(buildFreshGameFields(1, maxBallSeq));
      return match;
    }

    if (maxBallSeq > match.latestSeq) {
      match.latestSeq = maxBallSeq;
      await match.save();
    }

    return match;
  }

  /**
   * Serialize match transitions to guarantee monotonically increasing seq and zero races.
   */
  enqueue(task) {
    const run = this.stepChain.then(task, task);
    this.stepChain = run.catch(() => {});
    return run;
  }

  async stepDelivery(
    matchId = "demo",
    { forceWhenPaused = false, outcomeOverride = null } = {}
  ) {
    return this.enqueue(async () => {
      let match = await this.ensureDemoMatch();
      if (match.matchId !== matchId) {
        match = await Match.findOne({ matchId });
        if (!match) return null;
      }

      if (match.status === "paused" && !forceWhenPaused) {
        return { match: buildMatchSnapshot(match, []), ball: null };
      }

      // If previous game completed, hold result for POST_GAME_WAIT_TICKS then start a new game
      if (match.status === "completed") {
        match.postGameTicks = (match.postGameTicks || 0) + 1;
        if (match.postGameTicks < POST_GAME_WAIT_TICKS && !forceWhenPaused) {
          await match.save();
          return {
            match: buildMatchSnapshot(
              match,
              await Ball.find({ matchId, gameId: match.currentGameId })
                .sort({ seq: 1 })
                .lean()
            ),
            ball: null,
          };
        }

        const nextGameNum = (match.gameNumber || 1) + 1;
        const freshFields = buildFreshGameFields(nextGameNum, match.latestSeq);
        Object.assign(match, freshFields);
        await match.save();

        const freshSnapshot = buildMatchSnapshot(match, []);
        await realtimeBus.publish({
          type: "match_state",
          matchId,
          match: freshSnapshot,
        });
        return { match: freshSnapshot, ball: null };
      }

      const activeInnKey = match.innings === 1 ? "innings1" : "innings2";
      const inn = match[activeInnKey];
      const battingTeam =
        inn.battingTeamShort === match.teamA.shortName
          ? match.teamA
          : match.teamB;

      const overNumber = Math.min(
        match.maxOvers,
        Math.floor(inn.legalBalls / 6) + 1
      );
      const legalBeforeInOver = inn.legalBalls % 6;

      const outcome =
        outcomeOverride ||
        pickRandomOutcome(
          match.innings === 2,
          match.target != null ? Math.max(0, match.target - inn.totalRuns) : 0,
          Math.max(0, match.maxOvers * 6 - inn.legalBalls)
        );

      const isLegal = outcome.extraType === "none";
      const totalBallRuns = outcome.batterRuns + outcome.extraRuns;
      const nextSeq = match.latestSeq + 1;

      const strikerName = match.strikerName;
      const nonStrikerName = match.nonStrikerName;
      const bowlerName = match.currentBowlerName;

      // Update batting & bowling scorecards
      inn.totalRuns += totalBallRuns;
      if (isLegal) {
        inn.legalBalls += 1;
      }
      if (outcome.extraType === "wide") {
        inn.extras.wides += outcome.extraRuns;
      } else if (outcome.extraType === "noball") {
        inn.extras.noBalls += outcome.extraRuns;
      }

      const strikerStat = inn.batters.find((b) => b.name === strikerName);
      if (strikerStat) {
        strikerStat.runs += outcome.batterRuns;
        if (outcome.extraType !== "wide") {
          strikerStat.balls += 1;
        }
        if (outcome.batterRuns === 4) strikerStat.fours += 1;
        if (outcome.batterRuns === 6) strikerStat.sixes += 1;
        if (outcome.isWicket) {
          strikerStat.isOut = true;
          strikerStat.dismissal = `${outcome.wicketType} b ${bowlerName}`;
        }
      }

      const bowlerStat = inn.bowlers.find((b) => b.name === bowlerName);
      if (bowlerStat) {
        bowlerStat.runsConceded += totalBallRuns;
        if (isLegal) bowlerStat.legalBalls += 1;
        if (outcome.isWicket) bowlerStat.wickets += 1;
      }

      let dismissedBatter = "";
      if (outcome.isWicket) {
        inn.wickets += 1;
        dismissedBatter = strikerName;
      }

      const oversAfter = formatOvers(inn.legalBalls);
      const ballInOver = isLegal ? legalBeforeInOver + 1 : legalBeforeInOver;
      const overDisplay =
        outcome.extraType === "wide"
          ? `${overNumber - 1}.${legalBeforeInOver}wd`
          : outcome.extraType === "noball"
          ? `${overNumber - 1}.${legalBeforeInOver}nb`
          : `${overNumber - 1}.${ballInOver}`;

      const overCompleted = isLegal && inn.legalBalls % 6 === 0;
      const maxBallsReached = inn.legalBalls >= match.maxOvers * 6;
      const allOut = inn.wickets >= match.maxWickets;
      const chaseWon =
        match.innings === 2 &&
        match.target != null &&
        inn.totalRuns >= match.target;

      const inningsEnded = chaseWon || maxBallsReached || allOut;

      // Update striker / non-striker / bowler for NEXT ball
      if (outcome.isWicket && !inningsEnded) {
        const nextBatterName = battingTeam.squad[inn.nextBatterIndex];
        if (nextBatterName) {
          inn.batters.push({
            name: nextBatterName,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissal: "",
          });
          inn.nextBatterIndex += 1;
          match.strikerName = nextBatterName;
        }
      } else if (!outcome.isWicket && outcome.batterRuns % 2 === 1) {
        const temp = match.strikerName;
        match.strikerName = match.nonStrikerName;
        match.nonStrikerName = temp;
      }

      if (overCompleted && !inningsEnded) {
        const temp = match.strikerName;
        match.strikerName = match.nonStrikerName;
        match.nonStrikerName = temp;

        inn.bowlerIndex = (inn.bowlerIndex + 1) % inn.bowlers.length;
        match.currentBowlerName = inn.bowlers[inn.bowlerIndex].name;
      }

      // Transition innings or finish game
      if (inningsEnded) {
        if (match.innings === 1) {
          match.target = inn.totalRuns + 1;
          match.innings = 2;
          match.strikerName = match.innings2.batters[0].name;
          match.nonStrikerName = match.innings2.batters[1].name;
          match.currentBowlerName = match.innings2.bowlers[0].name;
        } else {
          match.status = "completed";
          match.postGameTicks = 0;
          if (chaseWon) {
            const wicketsLeft = match.maxWickets - inn.wickets;
            match.resultText = `${inn.battingTeamName} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}!`;
          } else if (inn.totalRuns === match.target - 1) {
            match.resultText = "Match Tied!";
          } else {
            const runMargin = match.target - 1 - inn.totalRuns;
            match.resultText = `${match.innings1.battingTeamName} won by ${runMargin} run${runMargin === 1 ? "" : "s"}!`;
          }
        }
      }

      match.latestSeq = nextSeq;
      match.markModified(activeInnKey);

      const ballInnings = activeInnKey === "innings1" ? 1 : 2;
      const ballDocData = {
        matchId,
        gameId: match.currentGameId,
        seq: nextSeq,
        innings: ballInnings,
        over: overNumber,
        ballInOver,
        overDisplay,
        isLegal,
        runs: totalBallRuns,
        batterRuns: outcome.batterRuns,
        extraRuns: outcome.extraRuns,
        extraType: outcome.extraType,
        isWicket: outcome.isWicket,
        wicketType: outcome.wicketType || "",
        dismissedBatter,
        batterName: strikerName,
        nonStrikerName,
        bowlerName,
        battingTeamShort: inn.battingTeamShort,
        bowlingTeamShort: inn.bowlingTeamShort,
        totalRunsAfter: inn.totalRuns,
        wicketsAfter: inn.wickets,
        oversAfter,
        commentary: null,
      };
      ballDocData.summaryText = buildDeliverySummary(ballDocData);

      // 1. Persist delivery & updated match BEFORE broadcasting
      const savedBall = (await Ball.create(ballDocData)).toObject();
      await match.save();

      // 2. Fetch current game balls to build complete snapshot
      const currentGameBalls = await Ball.find({
        matchId,
        gameId: match.currentGameId,
      })
        .sort({ seq: 1 })
        .lean();

      const snapshot = buildMatchSnapshot(match, currentGameBalls);

      // 3. Broadcast score & ball immediately (top-level type: "ball" and top-level seq)
      await realtimeBus.publish({
        type: "ball",
        matchId,
        gameId: match.currentGameId,
        seq: savedBall.seq,
        ball: savedBall,
        match: snapshot,
      });

      // 4. Settle predictions when over completes or innings concludes mid-over
      if (overCompleted || inningsEnded) {
        await settleOverPredictions(matchId, match.currentGameId, ballInnings, overNumber);
      }

      // 5. Generate & attach AI commentary asynchronously so slow AI never delays the match
      void this.attachCommentaryAsync(savedBall);

      return { match: snapshot, ball: savedBall };
    });
  }

  async attachCommentaryAsync(ball) {
    try {
      const commentary = await generateBallCommentary(ball);
      if (!commentary) return;

      await Ball.updateOne(
        { matchId: ball.matchId, seq: ball.seq },
        { $set: { commentary } }
      );

      await realtimeBus.publish({
        type: "commentary",
        matchId: ball.matchId,
        gameId: ball.gameId,
        seq: ball.seq,
        commentary,
      });
    } catch (err) {
      console.error("Async commentary attachment failed:", err.message);
    }
  }

  async control(matchId = "demo", action = "step", options = {}) {
    if (action === "pause") {
      const match = await this.ensureDemoMatch();
      if (match.status === "live") {
        match.status = "paused";
        await match.save();
      }
      const balls = await Ball.find({ matchId, gameId: match.currentGameId })
        .sort({ seq: 1 })
        .lean();
      const snapshot = buildMatchSnapshot(match, balls);
      await realtimeBus.publish({ type: "match_state", matchId, match: snapshot });
      return { status: "ok", action: "pause", match: snapshot };
    }

    if (action === "resume") {
      const match = await this.ensureDemoMatch();
      if (match.status === "paused") {
        match.status = "live";
        await match.save();
      }
      const balls = await Ball.find({ matchId, gameId: match.currentGameId })
        .sort({ seq: 1 })
        .lean();
      const snapshot = buildMatchSnapshot(match, balls);
      await realtimeBus.publish({ type: "match_state", matchId, match: snapshot });
      return { status: "ok", action: "resume", match: snapshot };
    }

    if (action === "new_game") {
      return this.enqueue(async () => {
        const match = await this.ensureDemoMatch();
        const nextGameNum = (match.gameNumber || 1) + 1;
        Object.assign(match, buildFreshGameFields(nextGameNum, match.latestSeq));
        await match.save();
        const snapshot = buildMatchSnapshot(match, []);
        await realtimeBus.publish({
          type: "match_state",
          matchId,
          match: snapshot,
        });
        return { status: "ok", action: "new_game", match: snapshot };
      });
    }

    if (action === "set_speed" && Number(options.intervalMs) >= 250) {
      this.stopLoop();
      this.startLoop(Number(options.intervalMs));
      return { status: "ok", action: "set_speed", intervalMs: Number(options.intervalMs) };
    }

    // Default action: generate one delivery right now
    const result = await this.stepDelivery(matchId, { forceWhenPaused: true });
    return { status: "ok", action: "step", ...result };
  }

  startLoop(intervalMs = Number(process.env.BALL_INTERVAL_MS) || 2000) {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => {
      void this.stepDelivery("demo").catch((err) => {
        console.error("Simulator tick error:", err.message);
      });
    }, intervalMs);
  }

  stopLoop() {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const matchSimulator = new MatchSimulator();
