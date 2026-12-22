import { useState } from "react";
import { navigateTabs } from "../tabs.js";
import { overs, rate, teams } from "../data/archive.js";
import { Filters, Flag, Score } from "./Common.jsx";

function badge(ball) {
  if (ball.isWicket) return ["W", "out"];
  if (["wide", "wides"].includes(ball.extraType)) return ["Wd", "extra"];
  if (["noball", "noballs"].includes(ball.extraType)) return ["Nb", "extra"];
  if (ball.extraType === "legbyes") return [ball.runs + "lb", "extra"];
  if (ball.extraType === "byes") return [ball.runs + "b", "extra"];
  return [ball.runs, ball.runs === 6 ? "six" : ball.runs === 4 ? "four" : ""];
}

export function Ball({ ball }) {
  const [label, cls] = badge(ball);
  return (
    <span className={"ball " + cls} title={ball.summaryText}>
      {label}
    </span>
  );
}

export function Scoreboard({ codes, scores, note, active, children }) {
  return (
    <section className="panel scoreboard" aria-label="Match score">
      <div className="pair">
        {codes.map((code, i) => {
          const score = scores[i];
          return (
            <div key={code}>
              <a href={"#/teams/" + code}>
                <Flag code={code} />
                {teams[code]}
              </a>
              <div className="score-big">
                {score ? <Score inn={score} /> : <small>Yet to bat</small>}
                {active === i + 1 && <i title="Batting" />}
              </div>
              {score && (
                <small>
                  Run rate {rate(score.totalRuns, score.legalBalls)}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <div className="equation">{note}</div>
      {children}
    </section>
  );
}

function Scorecard({ codes, scores, active, balls }) {
  const [selected, select] = useState(null);
  const i = selected ?? active - 1;
  const inn = scores[i];
  const falls = balls.filter((b) => b.innings === i + 1 && b.isWicket);
  return (
    <>
      <Filters
        label="Scorecard innings"
        items={codes.map((c) => teams[c])}
        value={teams[codes[i]]}
        onChange={(name) => select(codes.findIndex((c) => teams[c] === name))}
      />
      {inn ? (
        <>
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
              {inn.batters.map((p) => (
                <tr key={p.name}>
                  <td>
                    <b>{p.name}</b>
                    <small>{p.dismissal || "not out"}</small>
                  </td>
                  <td>
                    <b>{p.runs}</b>
                  </td>
                  <td>{p.balls}</td>
                  <td>{p.fours}</td>
                  <td>{p.sixes}</td>
                  <td>{rate(p.runs, p.balls, 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="between">
            Extras{" "}
            <b>
              {typeof inn.extras === "number"
                ? inn.extras
                : inn.extras.wides + inn.extras.noBalls}
            </b>
          </p>
          <p className="between">
            Total <Score inn={inn} />
          </p>
          <table className="score-table">
            <thead>
              <tr>
                <th>Bowler</th>
                <th>O</th>
                <th>R</th>
                <th>W</th>
                <th>Econ</th>
              </tr>
            </thead>
            <tbody>
              {inn.bowlers.map((p) => (
                <tr key={p.name}>
                  <td>
                    <b>{p.name}</b>
                  </td>
                  <td>{overs(p.legalBalls)}</td>
                  <td>{p.runsConceded}</td>
                  <td>
                    <b>{p.wickets}</b>
                  </td>
                  <td>{rate(p.runsConceded, p.legalBalls)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {falls.length > 0 && (
            <>
              <h3>Fall of wickets</h3>
              <p className="muted-text">
                {falls
                  .map(
                    (b) =>
                      b.totalRunsAfter +
                      "-" +
                      b.wicketsAfter +
                      " (" +
                      b.dismissedBatter +
                      ", " +
                      b.overDisplay +
                      ")",
                  )
                  .join(", ")}
              </p>
            </>
          )}
        </>
      ) : (
        <p className="muted-text">{teams[codes[i]]} have yet to bat.</p>
      )}
    </>
  );
}

function Commentary({ balls, codes }) {
  const [filter, setFilter] = useState("All balls");
  const [max, setMax] = useState(25);
  const list = balls
    .filter(
      (b) =>
        filter === "All balls" ||
        (filter === "Wickets" ? b.isWicket : b.batterRuns >= 4),
    )
    .reverse();
  return (
    <>
      <Filters
        label="Filter deliveries"
        items={["All balls", "Boundaries", "Wickets"]}
        value={filter}
        onChange={setFilter}
      />
      <div
        className="commentary-feed"
        tabIndex={0}
        role="region"
        aria-label="Ball-by-ball commentary"
      >
        {list.slice(0, max).map((b) => (
          <div className="delivery" key={b.seq}>
            <div>
              <b>{b.overDisplay}</b>
              <small>{codes[b.innings - 1]}</small>
            </div>
            <Ball ball={b} />
            <div>
              <b>
                {b.bowlerName} to {b.batterName}
              </b>
              <p>
                {b.commentary?.replace(/^.*?\): /, "") ||
                  (b.wicketType
                    ? b.dismissedBatter + " " + b.wicketType
                    : b.runs
                      ? b.runs +
                        (b.runs === 1 ? " run" : " runs") +
                        (b.extras ? " (" + b.extraType + ")" : "")
                      : "Dot ball")}
              </p>
            </div>
            <strong>
              {b.totalRunsAfter}/{b.wicketsAfter}
            </strong>
          </div>
        ))}
        {!list.length && (
          <p className="muted-text">
            {balls.length
              ? "No matching deliveries yet."
              : "Waiting for the first ball."}
          </p>
        )}
        {max < list.length && (
          <button
            className="btn btn-secondary"
            onClick={() => setMax((v) => v + 25)}
          >
            Older deliveries
          </button>
        )}
      </div>
    </>
  );
}

function Momentum({ codes, oversData, limit, balls }) {
  const [over, setOver] = useState(null);
  const maxRuns = Math.max(6, ...oversData.map((o) => o.runs));
  const current = over || oversData.at(-1)?.over || 1;
  return (
    <>
      <h3>Runs per over</h3>
      <div className="momentum-scroll">
        <div className="momentum-chart" style={{ minWidth: limit * 44 }}>
          {Array.from({ length: limit }, (_, idx) => (
            <button
              key={idx}
              aria-label={
                "Over " +
                (idx + 1) +
                ". " +
                oversData
                  .filter((o) => o.over === idx + 1)
                  .map(
                    (o) =>
                      codes[o.innings - 1] +
                      " " +
                      o.runs +
                      " runs, " +
                      o.wickets +
                      " wickets",
                  )
                  .join(". ")
              }
              aria-pressed={idx + 1 === current}
              onClick={() => setOver(idx + 1)}
            >
              {[1, 2].map((i) => {
                const item = oversData.find(
                  (o) => o.over === idx + 1 && o.innings === i,
                );
                return (
                  <i
                    key={i}
                    title={codes[i - 1] + " · " + (item?.runs ?? "–")}
                    style={{ height: ((item?.runs || 0) * 90) / maxRuns + "%" }}
                  >
                    {item?.wickets > 0 && <em />}
                  </i>
                );
              })}
              <small>{idx + 1}</small>
            </button>
          ))}
        </div>
      </div>
      <h3>Over {current}</h3>
      {codes.map((code, i) => {
        const item = oversData.find(
          (o) => o.over === current && o.innings === i + 1,
        );
        return (
          <div className="over-info" key={code}>
            <b>{code}</b>
            {item ? (
              <>
                <span>
                  {item.runs} runs · {item.wickets} wkts
                </span>
                <div className="deliveries">
                  {balls
                    .filter((b) => b.innings === i + 1 && b.over === current)
                    .map((b) => (
                      <Ball key={b.seq} ball={b} />
                    ))}
                </div>
              </>
            ) : (
              <span>Not bowled</span>
            )}
          </div>
        );
      })}
    </>
  );
}

export default function ScoreDetails({
  codes,
  scores,
  active,
  balls,
  limit,
  oversData,
  initial = "Commentary",
}) {
  const [view, select] = useState(initial);
  return (
    <section className="panel subviews">
      <div
        className="view-tabs"
        role="tablist"
        aria-label="Match detail views"
        onKeyDown={navigateTabs}
      >
        {["Commentary", "Scorecard", "Momentum"].map((k) => (
          <button
            role="tab"
            id={"detail-" + k}
            aria-controls="score-details"
            tabIndex={k === view ? 0 : -1}
            key={k}
            aria-selected={k === view}
            className={k === view ? "selected" : ""}
            onClick={() => select(k)}
          >
            {k}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        tabIndex={0}
        id="score-details"
        className="stack"
        aria-labelledby={"detail-" + view}
      >
        {view === "Commentary" && <Commentary balls={balls} codes={codes} />}
        {view === "Scorecard" && (
          <Scorecard
            codes={codes}
            scores={scores}
            active={active}
            balls={balls}
          />
        )}
        {view === "Momentum" && (
          <Momentum
            codes={codes}
            oversData={oversData}
            limit={limit}
            balls={balls}
          />
        )}
      </div>
    </section>
  );
}
