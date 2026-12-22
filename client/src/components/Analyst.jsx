import { useMemo, useState } from "react";
import { Activity, ChevronRight, Gauge } from "lucide-react";
import { seriesStats } from "../liveStats.js";
import { Ball } from "./ScoreDetails.jsx";
import { rate, overs as formatOvers } from "../data/archive.js";

export default function Analyst({ balls, maxOvers }) {
  const { players, overs } = useMemo(() => seriesStats(balls), [balls]);
  const [selected, select] = useState("");
  const [mode, change] = useState("Players");
  const wicket = balls.findLast((b) => b.isWicket);
  const high = [...overs].sort((a, b) => b.runs - a.runs)[0];
  const turning = wicket
    ? overs.find((o) => o.id === wicket.innings + "-" + wicket.over)
    : high;
  const last = balls.at(-1);
  const death = overs.filter((o) => o.over >= maxOvers - 1);
  const threat = [...death].sort((a, b) => b.runs - a.runs)[0];
  const player = players.find((p) => p.name === selected);
  const over = overs.find((o) => o.id === selected);
  function reveal(o) {
    if (o) {
      change("Overs");
      select(o.id);
    }
  }

  return (
    <section className="panel detail insights" aria-label="Live insights">
      <div className="section-head">
        <h2>Live insights</h2>
        <small>
          {last
            ? "Through " + last.battingTeamShort + " " + last.overDisplay
            : "Awaiting play"}
        </small>
      </div>
      <div className="insight-cards">
        <button disabled={!turning} onClick={() => reveal(turning)}>
          <b>
            <Activity size={18} /> Current Turning Point
          </b>
          <span>
            {wicket
              ? wicket.bowlerName +
                " dismissed " +
                wicket.batterName +
                " at " +
                wicket.totalRunsAfter +
                "/" +
                wicket.wicketsAfter +
                " (" +
                wicket.overDisplay +
                ")."
              : high
                ? "Biggest over so far · " +
                  high.team +
                  " scored " +
                  high.runs +
                  " in over " +
                  high.over +
                  "."
                : "Waiting for the opening ball."}
          </span>
          {turning && (
            <small>
              Inspect over {turning.over} <ChevronRight size={14} />
            </small>
          )}
        </button>
        <button disabled={!threat} onClick={() => reveal(threat)}>
          <b>
            <Gauge size={18} /> Death Over Threat
          </b>
          <span>
            {threat
              ? "Highest total in the final two overs · " +
                threat.team +
                " hit " +
                threat.runs +
                " from " +
                threat.legal +
                " legal balls in over " +
                threat.over +
                "."
              : "No deliveries recorded in overs " +
                (maxOvers - 1) +
                " and " +
                maxOvers +
                " yet."}
          </span>
          {threat && (
            <small>
              Inspect over {threat.over} <ChevronRight size={14} />
            </small>
          )}
        </button>
      </div>
      <div className="filters" role="group" aria-label="Stat breakdown">
        {["Players", "Overs"].map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              change(m);
              select("");
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="breakdowns">
        {(mode === "Players" ? players : overs).map((item) => {
          const key = item.name || item.id;
          return (
            <button
              key={key}
              aria-pressed={selected === key}
              onClick={() => select(key)}
            >
              {item.name || item.team + " · Over " + item.over}
            </button>
          );
        })}
      </div>
      <div className="breakdown" role="status">
        {player && (
          <>
            <b>{player.name}</b>
            {player.bat && (
              <p>
                {player.runs} runs off {player.balls} · {player.fours} fours ·{" "}
                {player.sixes} sixes · SR {rate(player.runs, player.balls, 100)}
              </p>
            )}
            {player.bowl && (
              <p>
                {player.wickets}/{player.conceded} in{" "}
                {formatOvers(player.legal)} overs · Economy{" "}
                {rate(player.conceded, player.legal)}
              </p>
            )}
          </>
        )}
        {over && (
          <>
            <b>
              {over.team} · Over {over.over} · {over.balls[0].bowlerName}
            </b>
            <p>
              {over.runs} runs · {over.wickets} wickets · {over.legal} legal
              balls
            </p>
            <div className="deliveries">
              {over.balls.map((b) => (
                <Ball key={b.seq} ball={b} />
              ))}
            </div>
          </>
        )}
        {!player && !over && (
          <span>Choose a player or over to see the recorded figures.</span>
        )}
      </div>
    </section>
  );
}
