import test from "node:test";
import assert from "node:assert/strict";
import { parseGames, parseNews } from "../feed/provider.js";
import { catalogue } from "../src/data/cricket.js";
import { byId } from "../src/data/archive.js";

const now = Date.parse("2026-12-26T08:00:00Z");
const feed = (...data) => ({ data, updated: now });
const game = {
  matchId: 151668,
  seriesId: 11913,
  seriesName: "Sri Lanka tour of India, 2026",
  matchDesc: "3rd T20I",
  matchFormat: "T20",
  startDate: "1798378200000",
  team1: { teamName: "India", teamSName: "IND" },
  team2: { teamName: "Sri Lanka", teamSName: "SL" },
  venueInfo: { city: "Pune", ground: "MCA Stadium" },
};
const page = (record) =>
  "<script>self.__next_f.push(" +
  JSON.stringify([1, JSON.stringify(record)]) +
  ")</script>";

test("Dec 22 and 24 include both innings offline, Pune stays in the schedule", () => {
  const { results, schedule, games } = catalogue([], now);
  assert.deepEqual(
    results.slice(0, 2).map((m) => m.id),
    ["cuttack", "rajkot"],
  );
  assert.deepEqual(
    byId.rajkot.card.innings.map((i) => i.runs),
    [168, 169],
  );
  assert.deepEqual(
    byId.cuttack.card.innings.map((i) => i.runs),
    [191, 161],
  );
  assert.equal(schedule.find((m) => m.id === "pune").time, "7:00 PM IST");
  assert.equal(games.filter((m) => m.series === byId.pune.series).length, 6);
});

test("provider records update a fixture once and convert sixth balls to completed overs", () => {
  const row = {
    matchInfo: { ...game, state: "In Progress", status: "Play" },
    matchScore: {
      team1Score: { inngs1: { runs: 92, wickets: 2, overs: 10.6 } },
    },
  };
  const [live] = parseGames(page(row));
  assert.equal(live.scores[0].overs, "11");
  assert.equal(live.id, "pune");
  assert.equal(live.date, "2026-12-27");
  const done = { ...live, phase: "result", note: "Match tied" };
  assert.equal(catalogue([feed(live)], now).live[0].id, "pune");
  const c = catalogue([feed(done), feed(live)], now);
  assert.equal(c.byId.pune.phase, "result");
  assert.equal(c.games.filter((m) => m.id === "pune").length, 1);
  assert.equal(
    catalogue([feed(live)], now + 240000).byId.pune.phase,
    "pending",
  );
});

test("series scores preserve local ODI replays", () => {
  const row = {
    matchInfo: {
      ...game,
      matchId: 151635,
      matchDesc: "3rd ODI",
      matchFormat: "ODI",
      startDate: "1797669000000",
      state: "Complete",
    },
  };
  const c = catalogue([feed(...parseGames(page(row)))], now);
  assert.equal(c.byId["cb-151635"].id, "1529237");
  assert.ok(c.byId["1529237"].innings);
  assert.equal(c.games.filter((m) => m.series === byId.pune.series).length, 6);
});

test("news accepts attributed headlines, decodes entities and rejects off-site links", () => {
  const item = (url) =>
    "<item><title><![CDATA[Day 1 &amp; 2]]></title><pubDate>Sat, 26 Dec 2026 05:00:00 GMT</pubDate><link>" +
    url +
    "</link></item>";
  const good = item("https://www.bbc.co.uk/sport/cricket/articles/story1");
  const news = parseNews(
    good + good + item("https://example.org/invalid"),
    "BBC Sport",
  );
  assert.equal(news.length, 1);
  assert.equal(news[0].title, "Day 1 & 2");
});
