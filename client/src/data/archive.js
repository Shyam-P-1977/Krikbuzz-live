import fixtures from "./fixtures.json" with { type: "json" };

export const teams = {
  IND: "India",
  AUS: "Australia",
  ENG: "England",
  NZ: "New Zealand",
  SA: "South Africa",
  PAK: "Pakistan",
  SL: "Sri Lanka",
  BAN: "Bangladesh",
  WI: "West Indies",
  "IND-W": "India Women",
  "SA-W": "South Africa Women",
  MUM: "Mumbai Mavericks",
  BLR: "Bengaluru Strikers",
};

export function prettyDate(date, year = false) {
  return new Date(date + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
}
export const overs = (n) => Math.floor(n / 6) + "." + (n % 6);
export const rate = (runs, balls, factor = 6) =>
  balls ? ((runs * factor) / balls).toFixed(2) : "0.00";
export const title = (m) => m.teams.map((t) => teams[t]).join(" vs ");
const ordinal = (n) => n + (["", "st", "nd", "rd"][n] || "th");
export const stage = (m) => m.stage || ordinal(m.number) + " " + m.format;
export const result = (m) => teams[m.winner] + " won by " + m.margin;

export const sources = {
  india:
    "https://www.bcci.tv/series/international/65d2b784-4a75-41ca-8415-a345042030d6/sri-lanka-in-india-9061",
  australia: "https://www.cricket.com.au/news/4473637/",
  england:
    "https://www.icc-cricket.com/tournaments/world-test-championship/news/state-of-play-as-the-icc-world-test-championship-2025-27-resumes",
};

function scheduled(id, number, date, city, ground, tour) {
  const india = tour === "india";
  const start = new Date(
    date + (india ? "T19:00:00+05:30" : "T10:30:00+11:00"),
  );
  return {
    id,
    number,
    date,
    city,
    venue: ground + ", " + city,
    source: sources[tour],
    teams: india ? ["IND", "SL"] : ["AUS", "NZ"],
    series: india ? "Sri Lanka tour of India" : "New Zealand tour of Australia",
    format: india ? "T20I" : "Test",
    start,
    time:
      start.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      }) + " IST",
  };
}
export const schedule = [
  scheduled(
    "rajkot",
    1,
    "2026-12-22",
    "Rajkot",
    "Niranjan Shah Stadium",
    "india",
  ),
  scheduled("cuttack", 2, "2026-12-24", "Cuttack", "Barabati Stadium", "india"),
  scheduled(
    "melbourne",
    3,
    "2026-12-26",
    "Melbourne",
    "Melbourne Cricket Ground",
    "australia",
  ),
  scheduled(
    "pune",
    3,
    "2026-12-27",
    "Pune",
    "Maharashtra Cricket Association Stadium",
    "india",
  ),
  scheduled(
    "sydney",
    4,
    "2027-01-04",
    "Sydney",
    "Sydney Cricket Ground",
    "australia",
  ),
];
export const isFuture = (m) => m.start > new Date();

// Translate the compact Cricsheet rows into a timeline once per opened match.
function unpackInnings(rows, players, innings) {
  let legal = 0,
    total = 0,
    wickets = 0;
  const oversSoFar = {};
  return rows.map(
    ([
      striker,
      partner,
      bowler,
      bat,
      extraType = "",
      extraRuns = 0,
      kind,
      out,
    ]) => {
      const over = Math.floor(legal / 6) + 1;
      const valid = !["wides", "noballs"].includes(extraType);
      const wicket = !!kind && kind !== "retired hurt";
      const runs = bat + extraRuns;
      const ballLabel = over - 1 + "." + ((legal % 6) + 1);
      if (valid) legal++;
      if (wicket) wickets++;
      total += runs;
      oversSoFar[over] = (oversSoFar[over] || 0) + runs;
      return {
        innings,
        over,
        overDisplay: ballLabel,
        overRuns: oversSoFar[over],
        extras: extraRuns,
        extraType,
        runs,
        batterRuns: bat,
        isLegal: valid,
        isWicket: wicket,
        wicketType: kind,
        dismissedBatter: players[out],
        bowlerName: players[bowler],
        batterName: players[striker],
        nonStrikerName: players[partner],
        totalRunsAfter: total,
        wicketsAfter: wickets,
        legal,
      };
    },
  );
}

export function timeline(game) {
  return game.innings
    .flatMap((rows, i) => unpackInnings(rows, game.players, i + 1))
    .map((ball, i) => ({ ...ball, seq: i + 1 }));
}

export function inningsStats(balls) {
  const batters = new Map(),
    bowlers = new Map(),
    byOver = new Map();
  let extras = 0;
  for (const b of balls) {
    for (const name of [b.batterName, b.nonStrikerName]) {
      if (!batters.has(name))
        batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0 });
    }
    const batter = batters.get(b.batterName);
    batter.runs += b.batterRuns;
    if (b.extraType !== "wides") batter.balls++;
    if (b.batterRuns === 4) batter.fours++;
    if (b.batterRuns === 6) batter.sixes++;
    extras += b.extras;
    if (b.wicketType) batters.get(b.dismissedBatter).dismissal = b.wicketType;
    if (!bowlers.has(b.bowlerName)) {
      bowlers.set(b.bowlerName, {
        name: b.bowlerName,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
      });
    }
    const bowler = bowlers.get(b.bowlerName);
    if (b.isLegal) bowler.legalBalls++;
    if (b.isWicket && b.wicketType !== "run out") bowler.wickets++;
    bowler.runsConceded += b.batterRuns + (b.isLegal ? 0 : b.extras);
    const over = byOver.get(b.over) || {
      over: b.over,
      runs: 0,
      wickets: 0,
      innings: b.innings,
    };
    over.runs += b.runs;
    if (b.isWicket) over.wickets++;
    byOver.set(b.over, over);
  }
  const last = balls.at(-1);
  return {
    totalRuns: last?.totalRunsAfter ?? 0,
    wickets: last?.wicketsAfter ?? 0,
    legalBalls: last?.legal ?? 0,
    overs: overs(last?.legal ?? 0),
    extras,
    batters: [...batters.values()],
    bowlers: [...bowlers.values()],
    overByOver: [...byOver.values()],
  };
}

export const results = fixtures.map((m) => ({
  ...m,
  scores: m.innings.map((rows, i) =>
    inningsStats(unpackInnings(rows, m.players, i + 1)),
  ),
}));
export const games = [...schedule, ...results];
export const byId = Object.fromEntries(games.map((m) => [m.id, m]));
export const series = [...new Set(games.map((m) => m.series))];
export const teamGames = (code) => games.filter((m) => m.teams.includes(code));
export function squad(code) {
  return [
    ...new Set(
      teamGames(code).flatMap(
        (m) => m.squads?.[m.teams.indexOf(code)].map((i) => m.players[i]) || [],
      ),
    ),
  ];
}
