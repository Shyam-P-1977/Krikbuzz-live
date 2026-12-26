import { useState } from "react";
import { ArrowUpRight, Trophy } from "lucide-react";
import { useCricket } from "../useCricket.js";
import { Flag, Score } from "./Common.jsx";
import { prettyDate, stage, teams } from "../data/archive.js";

export function SeriesSpotlight({ series, matches }) {
  const sides = [...new Set(matches.flatMap((m) => m.teams))].sort(
    (a, b) => Number(b === "IND") - Number(a === "IND"),
  );
  const tally = sides.map(
    (code) => matches.filter((m) => m.winner === code).length,
  );
  const format = matches[0].format;
  return (
    <section className="tour" aria-label={series + " " + format}>
      <a className="tour-intro" href={"#/series/" + encodeURIComponent(series)}>
        <span>
          {format} series <ArrowUpRight size={15} />
        </span>
        <strong>
          {sides[0]} <b>{tally.join("–")}</b> {sides[1]}
        </strong>
      </a>
      <div className="tour-dates">
        {matches.map((m) => (
          <a
            key={m.id}
            href={"#/match/" + m.id}
            className={"tour-stop " + m.phase}
          >
            <small>
              {prettyDate(m.date)} · {m.city}
            </small>
            <strong>
              {m.phase === "live"
                ? "Live now"
                : m.phase === "pending"
                  ? "Awaiting update"
                  : m.phase === "upcoming"
                    ? m.time
                    : m.note
                        ?.replace("India won by", "IND by")
                        .replace("Sri Lanka won by", "SL by") || stage(m)}
            </strong>
          </a>
        ))}
      </div>
    </section>
  );
}

export function ScoreSummary({ game }) {
  return (
    <div className="summary-board">
      {game.teams.map((code, i) => (
        <div className="team-line" key={i}>
          <Flag code={code} />
          <b>{game.names?.[i] || teams[code] || code}</b>
          <Score inn={game.scores?.[i]} />
        </div>
      ))}
      <strong>
        {game.phase === "pending" ? "Awaiting a score update" : game.note}
      </strong>
    </div>
  );
}

export function Scorecard({ game }) {
  const { card, cardError } = useCricket();
  const data = game.card || card;
  const [choice, choose] = useState(null);
  if (!data?.innings?.length)
    return (
      <p className="muted-text">
        {cardError || card
          ? "Player figures are unavailable. Check the linked scorecard for updates."
          : "Loading player figures…"}
      </p>
    );
  const index = choice ?? (game.phase === "live" ? data.innings.length - 1 : 0);
  const inn = data.innings[index] || data.innings[0];
  return (
    <section className="panel detail lineups">
      <div className="section-head">
        <h2>Scorecard</h2>
        {data.player && (
          <span className="potm">
            <Trophy size={16} />
            Player of the match · {data.player}
          </span>
        )}
      </div>
      <div className="filters">
        {data.innings.map((i, j) => (
          <button key={j} aria-pressed={j === index} onClick={() => choose(j)}>
            {i.name} · {i.runs}/{i.wickets}
            {i.declared ? "d" : ""} ({i.overs})
          </button>
        ))}
      </div>
      <table className="score-table">
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {inn.batters.map(([name, out, ...numbers], i) => (
            <tr key={i}>
              <td>
                <b>{name}</b>
                <small>{out}</small>
              </td>
              {numbers.map((n, j) => (
                <td key={j}>{n ?? "–"}</td>
              ))}
            </tr>
          ))}
          <tr>
            <td>Extras</td>
            <td>{inn.extras ?? "–"}</td>
            <td colSpan={4} />
          </tr>
          <tr>
            <td>
              <b>Total</b>
            </td>
            <td colSpan={5}>
              <b>
                {inn.runs}/{inn.wickets}
              </b>{" "}
              ({inn.overs} overs)
            </td>
          </tr>
        </tbody>
      </table>
      <table className="score-table">
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>M</th>
            <th>R</th>
            <th>W</th>
            <th>Econ</th>
          </tr>
        </thead>
        <tbody>
          {inn.bowlers.map((values, i) => (
            <tr key={i}>
              {values.map((n, j) => (
                <td key={j}>{n ?? "–"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
