// Derive these numbers exclusively from the active game's recorded deliveries.
export function partnership(balls, match) {
  const pair = new Set([match.strikerName, match.nonStrikerName]);
  let runs = 0,
    legal = 0;
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (
      b.innings !== match.innings ||
      b.gameId !== match.currentGameId ||
      b.isWicket ||
      !pair.has(b.batterName) ||
      !pair.has(b.nonStrikerName)
    )
      break;
    runs += b.runs;
    if (b.isLegal) legal++;
  }
  return { runs, legal };
}

// A transparent T5 heuristic. The split belongs to the batting team first.
// Start level at 1.75 runs per ball, discount wickets lost and narrow uncertainty
// as the innings runs out. A finished match always uses the actual result.
export function winEstimate(match) {
  const { innings, maxOvers, maxWickets, status, target } = match;
  const score = match["innings" + innings];
  const remaining = Math.max(0, maxOvers * 6 - score.legalBalls);
  const inHand = Math.max(0, maxWickets - score.wickets);
  if (status === "completed") {
    if (score.totalRuns === target - 1) return 50;
    return score.totalRuns >= target ? 100 : 0;
  }
  const par = 1.75;
  const potential = remaining * par * (inHand / maxWickets) ** 0.65;
  const delta =
    score.totalRuns +
    potential -
    (innings === 2 ? target - 0.5 : maxOvers * 6 * par);
  const uncertainty =
    Math.sqrt(remaining + (innings === 1 ? maxOvers * 6 : 0) + 1) * 1.6;
  return Math.min(
    99,
    Math.max(1, Math.round(100 / (1 + Math.exp(-delta / uncertainty)))),
  );
}

export function celebration(ball, match) {
  const batter = match["innings" + ball.innings].batters.find(
    (p) => p.name === ball.batterName,
  );
  const milestone = [50, 30].find(
    (n) => batter?.runs >= n && batter.runs - ball.batterRuns < n,
  );
  const type = ball.isWicket
    ? "wicket"
    : ball.batterRuns === 6
      ? "six"
      : ball.batterRuns === 4
        ? "four"
        : milestone
          ? "milestone"
          : null;
  if (!type) return null;
  const headline =
    type === "milestone" ? "Milestone" : type.toUpperCase() + "!";
  const detail = milestone
    ? ball.batterName + " reaches " + milestone + "+"
    : ball.batterName +
      (ball.isWicket ? " · " + ball.wicketType : " · +" + ball.runs + " runs");
  return { type, headline, detail, seq: ball.seq };
}

export function seriesStats(balls) {
  const players = new Map(),
    overs = new Map();
  function player(name) {
    if (!players.has(name))
      players.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        legal: 0,
        conceded: 0,
        wickets: 0,
        bat: false,
        bowl: false,
      });
    return players.get(name);
  }
  for (const b of balls) {
    const bat = player(b.batterName),
      bowl = player(b.bowlerName);
    bat.bat = true;
    bat.runs += b.batterRuns;
    if (b.extraType !== "wide") bat.balls++;
    if (b.batterRuns === 4) bat.fours++;
    if (b.batterRuns === 6) bat.sixes++;
    bowl.bowl = true;
    bowl.conceded += b.runs;
    if (b.isLegal) bowl.legal++;
    if (b.isWicket) bowl.wickets++;
    const id = b.innings + "-" + b.over;
    if (!overs.has(id))
      overs.set(id, {
        id,
        team: b.battingTeamShort,
        over: b.over,
        balls: [],
        runs: 0,
        wickets: 0,
        legal: 0,
      });
    const o = overs.get(id);
    o.balls.push(b);
    o.runs += b.runs;
    if (b.isLegal) o.legal++;
    if (b.isWicket) o.wickets++;
  }
  return { players: [...players.values()], overs: [...overs.values()] };
}
