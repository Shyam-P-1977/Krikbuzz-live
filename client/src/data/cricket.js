import { games as archive, teams, timed } from "./archive.js";
import { stories } from "./stories.js";

const key = (m) => m.date + m.teams.slice().sort().join("-") + m.format;
const replays = new Map(
  archive.filter((m) => m.innings).map((m) => [key(m), m]),
);
const stamp = (m) => m.start?.getTime() || Date.parse(m.date);
const byTime = (a, b) => stamp(a) - stamp(b);
const priority = { upcoming: 0, live: 1, result: 2 };

export function catalogue(feeds, now = Date.now()) {
  const matches = new Map(archive.map((m) => [m.id, m]));
  const names = { ...teams };
  const aliases = {};
  // Terminal results beat a delayed live feed. Keep the replay when both sources cover a game.
  for (const { data, updated } of feeds
    .filter(Boolean)
    .sort((a, b) => a.updated - b.updated)) {
    for (const row of data) {
      const replay = replays.get(key(row));
      if (replay) {
        matches.set(replay.id, { ...replay, seriesId: row.seriesId });
        aliases[row.id] = replay.id;
        continue;
      }
      const prev = matches.get(row.id);
      if (prev && priority[prev.phase] > priority[row.phase]) continue;
      const game = timed({ ...prev, ...row, updated });
      matches.set(row.id, game);
      row.teams.forEach((code, i) => {
        names[code] ||= row.names[i];
      });
    }
  }
  const byId = Object.fromEntries(matches);
  for (const [from, to] of Object.entries(aliases)) byId[from] = byId[to];
  const live = [],
    results = [],
    schedule = [],
    pending = [];
  for (const game of matches.values()) {
    if (game.innings || game.phase === "result") results.push(game);
    else if (game.phase === "live" && now - game.updated < 180000)
      live.push(game);
    else if (game.phase === "upcoming" && game.start > now) schedule.push(game);
    else {
      const waiting = { ...game, phase: "pending" };
      pending.push(waiting);
      byId[game.id] = waiting;
    }
  }
  results.sort((a, b) => byTime(b, a));
  schedule.sort(byTime);
  const games = [...live, ...pending, ...schedule, ...results];
  return {
    games,
    live,
    results,
    schedule,
    pending,
    byId,
    teams: names,
    series: [...new Set(games.map((m) => m.series))],
  };
}

const illustrations = [
  [/women|smriti|harmanpreet/i, "women"],
  [/australia|starc|renshaw|ashes|melbourne|cummins|bbl/i, "aus"],
  [/new zealand|kiwi|black caps/i, "nz"],
  [/sri lanka|india|kohli|rohit|kishan|ipl/i, "india"],
  [/england|stokes|root|english|bazball/i, "eng"],
  [/south africa|proteas/i, "sa"],
  [/pakistan|babar/i, "pak"],
  [/west indies|windies/i, "wi"],
];

export function headlines(items, bookmarks = []) {
  const all = new Map();
  for (const s of [...bookmarks, ...items, ...stories]) {
    const image =
      s.image ||
      illustrations.find(([pattern]) => pattern.test(s.title))?.[1] ||
      "ground";
    all.set(s.id, { ...s, image });
  }
  return [...all.values()].sort(
    (a, b) =>
      (b.published || Date.parse(b.date)) - (a.published || Date.parse(a.date)),
  );
}

export function age(timestamp) {
  const mins = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (!mins) return "Just now";
  if (mins < 60) return mins + " min ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  return Math.floor(mins / 1440) + "d ago";
}
