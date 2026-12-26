const base = "https://www.cricbuzz.com";
const aliases = {
  151646: "rajkot",
  151657: "cuttack",
  151668: "pune",
  151239: "melbourne",
  151250: "sydney",
};
const codes = {
  RSA: "SA",
  RSAW: "SA-W",
  INDW: "IND-W",
  SLW: "SL-W",
  AUSW: "AUS-W",
  NZW: "NZ-W",
  ENGW: "ENG-W",
  WIW: "WI-W",
  PAKW: "PAK-W",
  BANW: "BAN-W",
};
const tours = {
  11913: "Sri Lanka tour of India",
  11858: "New Zealand tour of Australia",
  11784: "India Women tour of South Africa",
};
const dateIST = (t) => new Date(t + 19800000).toISOString().slice(0, 10);
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Only decode public match records. Never evaluate scripts or return page HTML.
function payload(html) {
  const parts = [];
  for (const m of html.matchAll(
    /self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs,
  )) {
    try {
      parts.push(JSON.parse(m[1])[1]);
    } catch {}
  }
  return parts.join("");
}

function* objects(text, marker) {
  let pos = 0;
  while ((pos = text.indexOf(marker, pos)) !== -1) {
    const start = pos;
    let depth = 0,
      quote = false;
    do {
      const ch = text[pos++];
      if (quote && ch === "\\") pos++;
      else if (ch === '"') quote = !quote;
      else if (!quote && ch === "{") depth++;
      else if (!quote && ch === "}") depth--;
    } while (depth && pos < text.length);
    try {
      yield JSON.parse(text.slice(start, pos));
    } catch {}
  }
}

function overs(value) {
  if (value == null) return null;
  // The provider reports the sixth ball as e.g. 19.6.
  return String(value).endsWith(".6")
    ? String(Math.ceil(value))
    : String(value);
}

function score(team) {
  if (!team) return null;
  const innings = Object.values(team).filter((i) => i?.runs != null);
  const last = innings.at(-1);
  if (!last) return null;
  return {
    totalRuns: last.runs,
    wickets: last.wickets ?? 0,
    overs: overs(last.overs),
    previous: innings
      .slice(0, -1)
      .map(
        (i) =>
          i.runs +
          (i.wickets < 10 ? "/" + i.wickets : "") +
          (i.isDeclared ? "d" : ""),
      ),
  };
}

function normalize(info, matchScore) {
  const {
    matchId,
    seriesId,
    seriesName,
    team1,
    team2,
    venueInfo: v,
    matchDesc,
    state,
    status,
  } = info;
  const start = Number(info.startDate);
  if (
    !matchId ||
    !seriesName ||
    !team1?.teamSName ||
    !team2?.teamSName ||
    !Number.isFinite(start)
  )
    return;
  const names = [team1.teamName, team2.teamName];
  const teams = [team1, team2].map((t) => codes[t.teamSName] || t.teamSName);
  const stage = (matchDesc || info.matchFormat || "Match").replace(
    /, Day \d+$/,
    "",
  );
  const format = /T20I/i.test(stage)
    ? "T20I"
    : { TEST: "Test", "FIRST-CLASS": "First-class", "LIST-A": "List A" }[
        info.matchFormat
      ] ||
      info.matchFormat ||
      "Other";
  const phase = /complete|abandon|cancel|no result/i.test(state)
    ? "result"
    : !state || /upcoming|preview|^scheduled$/i.test(state)
      ? "upcoming"
      : "live";
  const note = (status || "").replace(/\bwkts?\b/g, (m) =>
    m === "wkt" ? "wicket" : "wickets",
  );
  const winner = names.findIndex((n) => note.startsWith(n + " won"));
  return {
    id: aliases[matchId] || "cb-" + matchId,
    matchId,
    seriesId,
    series: tours[seriesId] || seriesName,
    stage,
    format,
    start,
    date: dateIST(start),
    teams,
    names,
    phase,
    city: v?.city || "Venue TBC",
    venue: [v?.ground, v?.city].filter(Boolean).join(", ") || "Venue TBC",
    source:
      base +
      "/live-cricket-scorecard/" +
      matchId +
      "/" +
      slug(
        team1.teamSName +
          " vs " +
          team2.teamSName +
          " " +
          stage +
          " " +
          seriesName,
      ),
    ...(phase === "upcoming"
      ? {}
      : {
          note: note || state,
          winner: teams[winner],
          scores: [
            score(matchScore?.team1Score),
            score(matchScore?.team2Score),
          ],
        }),
  };
}

export function parseGames(html, schedule = false) {
  const text = payload(html);
  const games = new Map();
  function add(game) {
    if (game && !games.has(game.matchId)) games.set(game.matchId, game);
  }
  if (schedule) {
    for (const group of objects(text, '{"scheduleAdWrapper":')) {
      for (const series of group.scheduleAdWrapper.matchScheduleList || []) {
        for (const info of series.matchInfo || []) {
          add(normalize({ ...info, seriesName: series.seriesName }));
        }
      }
    }
  } else {
    for (const { matchInfo, matchScore } of objects(text, '{"matchInfo":{')) {
      add(normalize(matchInfo, matchScore));
    }
  }
  return [...games.values()];
}

export function parseCard(html, id) {
  const card = objects(payload(html), '{"scoreCard":').next().value;
  const header = card?.matchHeader;
  if (!header || header.matchId !== id || !Array.isArray(card.scoreCard))
    return;
  const game = normalize({
    ...header,
    startDate: header.matchStartTimestamp,
    matchDesc: header.matchDescription,
    seriesName: header.seriesDesc,
    venueInfo: { ...header.venue, ground: header.venue?.name },
    team1: { teamName: header.team1.name, teamSName: header.team1.shortName },
    team2: { teamName: header.team2.name, teamSName: header.team2.shortName },
  });
  const innings = card.scoreCard.map(
    ({
      batTeamDetails: bat,
      bowlTeamDetails: bowl,
      scoreDetails: s,
      extrasData,
    }) => ({
      name: bat.batTeamName,
      runs: s.runs,
      wickets: s.wickets,
      overs: overs(s.overs),
      extras: extrasData?.total,
      declared: s.isDeclared,
      batters: Object.values(bat.batsmenData || {})
        .filter((b) => b.balls || b.runs || b.outDesc)
        .map((b) => [
          b.batName,
          b.outDesc || "not out",
          b.runs,
          b.balls,
          b.fours,
          b.sixes,
          b.strikeRate,
        ]),
      bowlers: Object.values(bowl.bowlersData || {}).map((b) => [
        b.bowlName,
        overs(b.overs),
        b.maidens,
        b.runs,
        b.wickets,
        b.economy,
      ]),
    }),
  );
  if (game)
    game.scores = game.names.map((name) =>
      score(innings.filter((i) => i.name === name)),
    );
  return { game, innings, player: header.playersOfTheMatch?.[0]?.name };
}

function field(item, name) {
  const value =
    item.match(new RegExp("<" + name + ">(.*?)</" + name + ">", "s"))?.[1] ||
    "";
  return value
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/<[^>]*>/g, "")
    .trim()
    .replace(
      /&(amp|quot|apos|lt|gt|#39|#x27|#8217|#8211);/g,
      (_, k) =>
        ({
          amp: "&",
          quot: '"',
          apos: "'",
          lt: "<",
          gt: ">",
          "#39": "'",
          "#x27": "'",
          "#8217": "’",
          "#8211": "–",
        })[k],
    );
}

export function parseNews(xml, publisher) {
  const stories = [];
  for (const [, item] of xml.matchAll(/<item>(.*?)<\/item>/gs)) {
    const title = field(item, "title");
    const published = Date.parse(field(item, "pubDate"));
    const url = field(item, "url") || field(item, "link");
    if (
      !title ||
      !Number.isFinite(published) ||
      !/^https:\/\/(?:www\.)?(?:cricinfo\.com|espncricinfo\.com|bbc\.com|bbc\.co\.uk)\//i.test(
        url,
      )
    )
      continue;
    const source = url.split(/[?#]/)[0];
    const id = publisher.startsWith("BBC")
      ? "bbc-" + source.split("/").filter(Boolean).at(-1)
      : "espn-" + source.match(/\d+(?=\.html$|$)/)?.[0];
    if (id.includes("undefined") || stories.some((s) => s.id === id)) continue;
    const cover =
      field(item, "coverImages") ||
      item.match(/<media:thumbnail[^>]*url="([^"]+)"/)?.[1] ||
      "";
    const thumbnail =
      /^https:\/\/(?:p\.imgci\.com|ichef\.bbci\.co\.uk)\//i.test(cover)
        ? cover
        : undefined;
    stories.push({
      id,
      title,
      published,
      date: dateIST(published),
      source,
      publisher,
      thumbnail,
      category: "Headlines",
    });
  }
  return stories;
}

async function read(path) {
  const res = await fetch(path.startsWith("/") ? base + path : path, {
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) throw new Error("Source unavailable " + res.status);
  return res.text();
}
const matchPage = "/cricket-match/live-scores";
const schedules = ["international", "women", "league", "domestic"];
async function combine(promises) {
  const responses = await Promise.allSettled(promises);
  return responses.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

export async function feed(view, id) {
  if (view === "news") {
    const stories = await combine([
      read("https://www.espncricinfo.com/rss/content/story/feeds/0.xml").then(
        (xml) => parseNews(xml, "ESPNcricinfo"),
      ),
      read("https://feeds.bbci.co.uk/sport/cricket/rss.xml").then((xml) =>
        parseNews(xml, "BBC Sport"),
      ),
    ]);
    return stories.sort((a, b) => b.published - a.published).slice(0, 40);
  }
  if (view === "live") return parseGames(await read(matchPage));
  if (view === "fixtures") {
    const list = await combine([
      ...schedules.map((type) =>
        read("/cricket-schedule/upcoming-series/" + type).then((html) =>
          parseGames(html, true),
        ),
      ),
      read(matchPage + "/recent-matches").then((html) =>
        parseGames(html).filter((g) => g.phase === "result"),
      ),
      // Keep the archived tours complete when their final games leave the recent feed.
      ...Object.keys(tours).map((id) =>
        feed("series", Number(id)).then((games) =>
          games.filter((g) => g.phase !== "live"),
        ),
      ),
    ]);
    return [...new Map(list.map((g) => [g.id, g])).values()];
  }
  if (view === "series")
    return parseGames(
      await read("/cricket-series/" + id + "/matches/matches"),
    ).filter((g) => g.seriesId === id);
  if (view === "card")
    return parseCard(
      await read("/live-cricket-scorecard/" + id + "/match"),
      id,
    );
}
