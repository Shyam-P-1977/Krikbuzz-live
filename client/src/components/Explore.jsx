import { useContext, useState } from "react";
import {
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  ExternalLink,
  Link2,
  MapPin,
} from "lucide-react";
import {
  prettyDate,
  rate,
  results,
  squad,
  stage,
  teamGames,
  teams,
  title,
} from "../data/archive.js";
import { useCricket } from "../useCricket.js";
import { ScoreSummary, Scorecard, SeriesSpotlight } from "./Coverage.jsx";
import {
  Empty,
  FeedStatus,
  Filters,
  Flag,
  Library,
  MatchCard,
  SaveButton,
  SeeAll,
  StoryRow,
  Stadium,
} from "./Common.jsx";

export function Back({ path = "", children = "Home" }) {
  return (
    <a href={"#/" + path} className="back">
      <ArrowLeft size={15} />
      {children}
    </a>
  );
}

function GameList({ list, demo, dated = false }) {
  return (
    <div className="match-list">
      {list.map((m) => (
        <div key={m.id}>
          {dated && <h3 className="date">{prettyDate(m.date, true)}</h3>}
          <MatchCard game={m} />
        </div>
      ))}
      {demo && <MatchCard />}
      {!demo && !list.length && <Empty>No matches in this selection.</Empty>}
    </div>
  );
}

export function Scores({ section, calendar }) {
  const { games, schedule, results, live, teams } = useCricket();
  const [format, setFormat] = useState("All formats");
  const [filter, setFilter] = useState("");
  const view = calendar ? "upcoming" : section || "all";
  const all = { all: games, live, upcoming: schedule, results };
  const formats = [
    "All formats",
    ...new Set((all[view] || []).map((m) => m.format)),
  ];
  const filtered = (all[view] || []).filter(
    (m) =>
      (format === formats[0] || m.format === format) &&
      (!filter || m.teams.includes(filter)),
  );
  const demo =
    view === "all" &&
    format === formats[0] &&
    (!filter || ["BLR", "MUM"].includes(filter));
  return (
    <div className="stack page">
      <div className="section-head feed-head">
        <h1>{calendar ? "Cricket Schedule" : "Cricket Scores"}</h1>
        <FeedStatus type={calendar ? "fixtures" : "scores"} />
      </div>
      <div className="view-tabs">
        {["All", "Live", "Upcoming", "Results"].map((k) => (
          <a
            key={k}
            className={view === k.toLowerCase() ? "selected" : ""}
            href={
              k === "Upcoming" ? "#/schedule" : "#/scores/" + k.toLowerCase()
            }
          >
            {k}
          </a>
        ))}
      </div>
      <div className="control-row">
        <Filters
          label="Match format"
          items={formats}
          value={format}
          onChange={setFormat}
        />
        <select
          aria-label="Filter by team"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All teams</option>
          {Object.entries(teams)
            .filter(
              ([code]) =>
                view === "all" ||
                all[view]?.some((g) => g.teams.includes(code)),
            )
            .map(([code, name]) => (
              <option value={code} key={code}>
                {name}
              </option>
            ))}
        </select>
      </div>
      <GameList list={filtered} demo={demo} dated={view !== "live"} />
      <p className="muted-text">
        Scores via Cricbuzz · Times in IST · Live scores refresh every 45
        seconds while this tab is open. Updates can be delayed.
      </p>
      {view === "live" && (
        <SeeAll href="#/match/demo">Play the T5 simulation</SeeAll>
      )}
    </div>
  );
}

function downloadFixture(game) {
  const stamp = (date) =>
    date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const file = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Krikbuzz//EN",
    "BEGIN:VEVENT",
    "UID:" + game.id + "-" + game.date + "@krikbuzz.local",
    "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + stamp(game.start),
    "DURATION:" + (game.format === "Test" ? "PT7H" : "PT4H"),
    "SUMMARY:" +
      title(game) +
      " - " +
      stage(game) +
      (game.format === "Test" ? " (Day 1)" : ""),
    "LOCATION:" + game.venue.replaceAll(",", "\\,"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([file], { type: "text/calendar" }));
  a.download = game.id + ".ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Fixture({ game }) {
  const { games } = useCricket();
  const scheduled = game.phase === "upcoming";
  return (
    <div className="page stack">
      <div className="section-head feed-head">
        <Back path={scheduled ? "schedule" : "scores"}>
          {scheduled ? "Schedule" : "All scores"}
        </Back>
        <FeedStatus />
      </div>
      <div className="panel detail">
        <a
          className="eyebrow"
          href={"#/series/" + encodeURIComponent(game.series)}
        >
          {game.series}
        </a>
        <h1>
          {title(game)} · {stage(game)}
        </h1>
        <p>
          <MapPin size={16} /> {game.venue}
        </p>
        <h2>
          {prettyDate(game.date, true)} · {game.time}
        </h2>
        {scheduled ? <p>Scheduled start</p> : <ScoreSummary game={game} />}
        <div className="inline-actions">
          {scheduled && (
            <button
              className="btn btn-primary"
              onClick={() => downloadFixture(game)}
            >
              <CalendarPlus size={17} />
              Add to calendar
            </button>
          )}
          <a
            className="btn btn-secondary"
            href={game.source}
            target="_blank"
            rel="noreferrer"
          >
            {scheduled ? "Match source" : "Source scorecard"}
            <ExternalLink size={15} />
          </a>
        </div>
      </div>
      {!scheduled && <Scorecard game={game} />}
      <h2>More in this series</h2>
      <GameList
        list={games.filter((m) => m.series === game.series && m.id !== game.id)}
        dated
      />
    </div>
  );
}

export function News({ id }) {
  const { stories, byId } = useCricket();
  const { saved } = useContext(Library);
  const [category, select] = useState(id === "saved" ? "Saved" : "All news");
  const [copied, setCopied] = useState("");
  const story = stories.find((s) => s.id === id && !s.publisher);
  if (!story) {
    const list = stories.filter(
      (s) =>
        category === "All news" ||
        s.category === category ||
        (category === "Saved" && saved.includes(s.id)),
    );
    return (
      <div className="page stack">
        <div className="section-head feed-head">
          <h1>Cricket News</h1>
          <FeedStatus type="news" />
        </div>
        <Filters
          label="News category"
          items={[
            "All news",
            ...new Set(stories.map((s) => s.category)),
            "Saved",
          ]}
          value={category}
          onChange={select}
        />
        <div className="panel latest">
          {list.map((s) => (
            <StoryRow key={s.id} story={s} full />
          ))}
          {!list.length && (
            <Empty>
              Use the bookmark on a story to save it here on this device.
            </Empty>
          )}
        </div>
      </div>
    );
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied("Link copied");
    } catch {
      setCopied(location.href);
    }
  }
  return (
    <div className="page stack">
      <Back path="news">All news</Back>
      <div className="home-grid">
        <article className="panel article">
          <span className="eyebrow">{story.category}</span>
          <h1>{story.title}</h1>
          <div className="article-tools">
            {prettyDate(story.date, true)} · Krikbuzz
            <button className="round" aria-label="Copy link" onClick={share}>
              <Link2 size={17} />
            </button>
            <SaveButton id={id} />
          </div>
          {copied && (
            <div role="status" className="accent">
              {copied}
            </div>
          )}
          <img src={"/images/" + story.image + ".webp"} alt="" />
          <small>AI-generated illustration</small>
          {story.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {story.match ? (
            <SeeAll href={"#/match/" + story.match}>
              {byId[story.match].start
                ? "Match details"
                : "Full scorecard and replay"}
            </SeeAll>
          ) : (
            <SeeAll href={story.source}>ICC World Test Championship</SeeAll>
          )}
        </article>
        <div className="stack">
          {story.match && <MatchCard game={byId[story.match]} />}
          <div className="panel latest">
            <h2>Related stories</h2>
            {stories
              .filter((s) => s !== story)
              .slice(0, 4)
              .map((s) => (
                <StoryRow story={s} key={s.id} />
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Series({ name }) {
  const { games, series } = useCricket();
  const list = games
    .filter((m) => m.series === name)
    .sort((a, b) => a.date.localeCompare(b.date));
  const formats = [...new Set(list.map((m) => m.format))];
  const { series: featuredSeries } = games.find((g) => g.id === "pune");
  if (!list.length)
    return (
      <div className="page stack">
        <h1>Cricket Series</h1>
        <div className="directory">
          {[featuredSeries, ...series.filter((s) => s !== featuredSeries)].map(
            (s) => {
              const matches = games.filter((m) => m.series === s);
              return (
                <a
                  className="panel directory-link"
                  key={s}
                  href={"#/series/" + encodeURIComponent(s)}
                >
                  <div>
                    <div className="inline-actions">
                      {matches[0].teams.map((c, i) => (
                        <Flag key={i} code={c} />
                      ))}
                    </div>
                    <h3>{s}</h3>
                    <p>
                      {matches[0].date.slice(0, 4)} · {matches.length}{" "}
                      {matches.length === 1 ? "match" : "matches"}
                    </p>
                  </div>
                  <ChevronRight size={19} />
                </a>
              );
            },
          )}
        </div>
      </div>
    );
  return (
    <div className="page stack">
      <Back path="series">All series</Back>
      <h1>{name}</h1>
      {name === featuredSeries && (
        <SeriesSpotlight
          series={name}
          matches={list.filter((m) => m.format === "T20I")}
        />
      )}
      {formats.reverse().map((format) => (
        <section className="stack" key={format}>
          <h2>{format}</h2>
          <GameList list={list.filter((m) => m.format === format)} dated />
        </section>
      ))}
      {list.some((m) => m.winner) && (
        <RankingTable list={list.filter((m) => m.winner)} />
      )}
    </div>
  );
}

export function Teams({ code, player }) {
  const { teams, games } = useCricket();
  const { match } = useContext(Stadium);
  if (!teams[code])
    return (
      <div className="page stack">
        <h1>Cricket Teams</h1>
        <div className="directory">
          {Object.entries(teams).map(([id, name]) => (
            <a key={id} className="panel directory-link" href={"#/teams/" + id}>
              <Flag code={id} />
              <h3>{name}</h3>
              <ChevronRight size={19} />
            </a>
          ))}
        </div>
      </div>
    );
  const demo = code === "BLR" || code === "MUM";
  const players = demo
    ? [match?.teamA, match?.teamB].find((t) => t?.shortName === code)?.squad
    : squad(code);
  return (
    <div className="page stack">
      <Back path="teams">All teams</Back>
      <h1 className="team-name">
        <Flag code={code} />
        {teams[code]}
      </h1>
      {players?.length > 0 && (
        <div className="panel detail">
          <h2>{demo ? "Playing XI" : "Players in the archive"}</h2>
          <div className="players">
            {players.map((n) => (
              <a
                className={n === player ? "selected" : ""}
                key={n}
                href={
                  "#/teams/" +
                  code +
                  (n === player ? "" : "/" + encodeURIComponent(n))
                }
              >
                {n}
              </a>
            ))}
          </div>
          {player && (
            <PlayerStats
              code={code}
              player={player}
              match={match}
              demo={demo}
            />
          )}
        </div>
      )}
      <h2>Matches</h2>
      <GameList
        list={games.filter((g) => g.teams.includes(code))}
        demo={demo}
        dated
      />
    </div>
  );
}

function PlayerStats({ code, player, match, demo }) {
  const list = demo
    ? [
        {
          id: "demo",
          teams: [
            match.innings1.battingTeamShort,
            match.innings2.battingTeamShort,
          ],
          scores: [match.innings1, match.innings2],
        },
      ]
    : teamGames(code).filter((m) => m.innings && m.players.includes(player));
  return (
    <div className="player-history">
      <h3>{player}</h3>
      {list.map((m) => {
        const i = m.teams.indexOf(code);
        const bat = m.scores[i].batters.find((b) => b.name === player);
        const bowl = m.scores[1 - i].bowlers.find((b) => b.name === player);
        return (
          <a className="series-row" key={m.id} href={"#/match/" + m.id}>
            <span>
              vs {teams[m.teams[1 - i]]} ·{" "}
              {m.date ? prettyDate(m.date, true) : "T5 simulation"}
            </span>
            <strong>
              {bat ? bat.runs + " (" + bat.balls + ")" : "DNB"}{" "}
              {bowl && " · " + bowl.wickets + "/" + bowl.runsConceded}
            </strong>
          </a>
        );
      })}
    </div>
  );
}

function RankingTable({ list }) {
  const { teams } = useCricket();
  const [view, select] = useState("Teams");
  const included = view === "Teams" ? list : list.filter((m) => m.innings);
  const table = {};
  included.forEach((m) =>
    m.teams.forEach((code, i) => {
      if (view === "Teams") {
        const row = (table[code] ||= {
          name: teams[code],
          code,
          played: 0,
          score: 0,
        });
        row.played++;
        if (m.winner === code) row.score++;
        return;
      }
      const batting = view === "Batting";
      const records = batting ? m.scores[i].batters : m.scores[1 - i].bowlers;
      for (const p of records) {
        const row = (table[code + p.name] ||= {
          name: p.name,
          code,
          played: 0,
          score: 0,
          balls: 0,
          runs: 0,
        });
        row.played++;
        row.score += batting ? p.runs : p.wickets;
        row.balls += batting ? p.balls : p.legalBalls;
        row.runs += batting ? p.runs : p.runsConceded;
      }
    }),
  );
  const rows = Object.values(table).sort(
    (a, b) =>
      b.score - a.score || a.played - b.played || a.name.localeCompare(b.name),
  );
  return (
    <section className="panel detail">
      <Filters
        label="Ranking type"
        items={
          list.some((m) => m.innings)
            ? ["Teams", "Batting", "Bowling"]
            : ["Teams"]
        }
        value={view}
        onChange={select}
      />
      <p>
        Based on {included.length} {view !== "Teams" && "archived "}
        {included.length === 1 ? "match" : "matches"}. Ties favour fewer
        appearances.
      </p>
      <table className="score-table ranks">
        <thead>
          <tr>
            <th>{view === "Teams" ? "Team" : "Player"}</th>
            <th>{view === "Teams" ? "Played" : "Inns"}</th>
            <th>
              {view === "Teams" ? "Lost" : view === "Batting" ? "SR" : "Econ"}
            </th>
            <th>
              {view === "Teams" ? "Won" : view === "Batting" ? "Runs" : "Wkts"}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 30).map((row, i) => (
            <tr key={row.code + row.name}>
              <td>
                <a
                  href={
                    "#/teams/" +
                    row.code +
                    (view === "Teams" ? "" : "/" + encodeURIComponent(row.name))
                  }
                >
                  <small>{i + 1}</small>
                  <Flag code={row.code} />
                  {row.name}
                </a>
              </td>
              <td>{row.played}</td>
              <td>
                {view === "Teams"
                  ? row.played - row.score
                  : rate(row.runs, row.balls, view === "Batting" ? 100 : 6)}
              </td>
              <td>
                <b>{row.score}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Rankings() {
  const [format, select] = useState("T20I");
  return (
    <div className="page stack">
      <h1>Archive Rankings</h1>
      <Filters
        label="Match format"
        items={["T20I", "ODI"]}
        value={format}
        onChange={select}
      />
      <RankingTable list={results.filter((m) => m.format === format)} />
    </div>
  );
}
