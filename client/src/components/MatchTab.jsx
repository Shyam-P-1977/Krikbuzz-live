import { useContext, useEffect, useMemo, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, Trophy } from "lucide-react";
import {
  inningsStats,
  prettyDate,
  result,
  stage,
  teams,
  timeline,
  title,
} from "../data/archive.js";
import { Empty, matchNote, Stadium } from "./Common.jsx";
import { Back } from "./Explore.jsx";
import ScoreDetails, { Ball, Scoreboard } from "./ScoreDetails.jsx";
import PredictTab from "./PredictTab.jsx";
import ChatTab from "./ChatTab.jsx";
import AskTab from "./AskTab.jsx";

export function ArchiveMatch({ game, replay }) {
  const all = useMemo(() => timeline(game), [game]);
  const [pos, seek] = useState(replay ? all.length - 24 : all.length);
  const [playing, play] = useState(replay);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return;
    if (pos >= all.length) {
      play(false);
      return;
    }
    const t = setTimeout(() => seek(pos + 1), 1400 / speed);
    return () => clearTimeout(t);
  }, [pos, playing, speed, all]);
  function jump(n) {
    play(false);
    seek(Math.min(all.length, Math.max(1, n)));
  }
  const balls = all.slice(0, pos);
  const active = balls.at(-1).innings;
  const scores = [1, 2]
    .slice(0, active)
    .map((i) => inningsStats(balls.filter((b) => b.innings === i)));
  const last = balls.at(-1);
  const done = pos === all.length;
  const note = done
    ? result(game)
    : active === 1
      ? teams[game.teams[0]] + " batting"
      : teams[game.teams[1]] +
        " need " +
        (scores[0].totalRuns + 1 - scores[1].totalRuns) +
        " from " +
        (game.overs * 6 - scores[1].legalBalls) +
        " balls";
  return (
    <div className="stack page">
      <Back path="scores/results">Results</Back>
      <div>
        <h1>
          {title(game)} · {stage(game)}
        </h1>
        <p className="muted-text">
          {game.venue} · {prettyDate(game.date, true)}
        </p>
      </div>
      <div className="home-grid">
        <div className="stack">
          <Scoreboard
            scores={scores}
            codes={game.teams}
            note={note}
            active={done ? null : active}
          >
            <div className="playback">
              <div className="control-row">
                <h3>Ball-by-ball replay</h3>
                <select
                  aria-label="Replay speed"
                  value={speed}
                  onChange={(e) => setSpeed(+e.target.value)}
                >
                  {[1, 2, 4, 8].map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="range"
                aria-label="Replay position"
                min="1"
                max={all.length}
                value={pos}
                onChange={(e) => jump(+e.target.value)}
              />
              <div className="inline-actions">
                <button
                  className="round"
                  aria-label="Previous ball"
                  disabled={pos === 1}
                  onClick={() => jump(pos - 1)}
                >
                  <SkipBack size={16} />
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (done) seek(1);
                    play(!playing);
                  }}
                >
                  {playing ? <Pause size={15} /> : <Play size={15} />}
                  {playing ? "Pause" : done ? "Replay" : "Play"}
                </button>
                <button
                  className="round"
                  disabled={done}
                  aria-label="Next ball"
                  onClick={() => jump(pos + 1)}
                >
                  <SkipForward size={16} />
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => jump(game.innings[0].length + 1)}
                >
                  Chase
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => jump(all.length)}
                >
                  Result
                </button>
              </div>
              <p className="inline-actions">
                <Ball ball={last} />
                {last.overDisplay} · {last.bowlerName} to {last.batterName}
              </p>
            </div>
          </Scoreboard>
          <ScoreDetails
            codes={game.teams}
            scores={scores}
            active={active}
            balls={balls}
            limit={game.overs}
            oversData={scores.flatMap((s) => s.overByOver)}
            initial={replay ? "Commentary" : "Scorecard"}
          />
        </div>
        <aside className="stack">
          <section className="panel detail">
            <a
              className="eyebrow"
              href={"#/series/" + encodeURIComponent(game.series)}
            >
              {game.series}
            </a>
            <h2>Match information</h2>
            <p>
              {game.toss.winner} won the toss and chose to {game.toss.decision}.
            </p>
            {done && (
              <p>
                <Trophy size={17} /> Player of the match · {game.star}
              </p>
            )}
            {game.teams.map((code, i) => (
              <details key={code}>
                <summary>{teams[code]} squad</summary>
                {game.squads[i].map((idx) => (
                  <p key={idx}>{game.players[idx]}</p>
                ))}
              </details>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
}

function LiveDetail({ m, s }) {
  return (
    <>
      <Scoreboard
        scores={[m.innings1, m.innings === 2 ? m.innings2 : null]}
        active={m.status === "completed" ? null : m.innings}
        codes={[m.innings1.battingTeamShort, m.innings2.battingTeamShort]}
        note={matchNote(m)}
      >
        <div className="playback">
          {m.chase && (
            <p>
              Target {m.chase.target} · Required rate {m.chase.requiredRunRate}
            </p>
          )}
          {m.currentBatters.map((p) => (
            <p key={p.name} className="between">
              <b>
                {p.name}
                {p.name === m.strikerName && "*"}
              </b>
              {p.runs} ({p.balls})
            </p>
          ))}
          <p className="between">
            {m.currentBowlerName}
            <b>
              {m.currentBowler?.wickets}/{m.currentBowler?.runsConceded} (
              {m.currentBowler?.overs})
            </b>
          </p>
          <div className="inline-actions">
            <b>Over {m.currentOver}</b>
            {m.currentOverBalls.map((b) => (
              <Ball ball={b} key={b.seq} />
            ))}
            <small>seq #{m.latestSeq}</small>
          </div>
          {s.ballFlash && <b className="accent">{s.ballFlash.label}</b>}
        </div>
      </Scoreboard>
      <section className="panel detail">
        <div className="section-head">
          <h3>Fan reactions</h3>
          {s.activeBurst && (
            <span className="reaction-burst-pill">{s.activeBurst.label}</span>
          )}
        </div>
        <div className="inline-actions">
          {Object.entries({
            clap: "👏 Shot!",
            fire: "🔥 Fire!",
            six: "💥 Six!",
            wicket: "🎯 Wicket!",
          }).map(([key, label]) => (
            <button
              key={key}
              className="btn btn-secondary"
              onClick={() => s.handleSendReaction(key)}
            >
              {label} {s.reactions[key]}
            </button>
          ))}
        </div>
      </section>
      <ScoreDetails
        codes={[m.innings1.battingTeamShort, m.innings2.battingTeamShort]}
        scores={[m.innings1, m.innings === 2 ? m.innings2 : null]}
        balls={s.balls}
        active={m.innings}
        limit={m.maxOvers}
        oversData={m.overByOver}
      />
      {m.innings1Highlights.length > 0 && (
        <section className="panel detail">
          <h2>Innings highlights</h2>
          {[...m.innings1Highlights, ...m.innings2Highlights].map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </section>
      )}
    </>
  );
}

export default function MatchTab({ tab }) {
  const s = useContext(Stadium);
  const m = s.match;
  const active = ["chat", "ask", "predict"].includes(tab) ? tab : "match";
  if (!m)
    return (
      <div className="page">
        <Empty>
          {s.loadError
            ? "The live simulator is unavailable. Retrying…"
            : "Connecting to the live simulator…"}
        </Empty>
      </div>
    );
  return (
    <div className="stack page">
      <Back path="scores">Live Scores</Back>
      <div>
        <h1 className="match-title">{m.title}</h1>
        <p className="muted-text">
          {m.venue} · T5 simulation #{m.gameNumber} ·{" "}
          <b className={"conn-" + s.wsStatus}>{s.wsStatus}</b>{" "}
          {s.lastUpdatedText}
        </p>
      </div>
      <div className="view-tabs" role="tablist">
        {["Match", "Predict", "Chat", "Ask"].map((name) => (
          <a
            key={name}
            role="tab"
            aria-selected={active === name.toLowerCase()}
            className={
              "nav-tab " + (active === name.toLowerCase() ? "selected" : "")
            }
            href={"#/match/demo/" + name.toLowerCase()}
          >
            {name}
          </a>
        ))}
      </div>
      {s.loadError && <p className="alert alert-error">{s.loadError}</p>}
      {s.user?.role === "admin" && (
        <div className="inline-actions">
          {["step", m.status === "paused" ? "resume" : "pause", "new_game"].map(
            (action) => (
              <button
                key={action}
                className="btn btn-secondary"
                onClick={() => s.handleAdminAction(action)}
              >
                {action.replace("_", " ")}
              </button>
            ),
          )}
        </div>
      )}
      <div className="home-grid">
        <div className="stack">
          {active === "match" && <LiveDetail s={s} m={m} />}
          {active === "predict" && (
            <PredictTab
              key={m.currentGameId}
              match={m}
              user={s.user}
              leaderboardData={s.leaderboardData}
              onPredictionSaved={s.handlePredictionSaved}
              onOpenAuth={s.setAuthModalMode}
            />
          )}
          {active === "chat" && (
            <ChatTab
              matchId="demo"
              messages={s.chatMessages}
              user={s.user}
              draft={s.chatDraft}
              onDraftChange={s.setChatDraft}
              onMessageCreated={s.handleChatMessageCreated}
              onOpenAuth={s.setAuthModalMode}
            />
          )}
          {active === "ask" && <AskTab matchId="demo" />}
        </div>
        <aside className="side-column stack">
          <section className="panel detail">
            <h2>
              {m.currentScore.battingTeamShort} {m.currentScore.totalRuns}/
              {m.currentScore.wickets} ({m.currentScore.overs})
            </h2>
            <p>{matchNote(m)}</p>
            <a className="btn btn-primary" href="#/match/demo/predict">
              Predict the next over
            </a>
          </section>
          <section className="panel detail">
            <h2>Top predictors</h2>
            {s.leaderboardData.leaderboard.slice(0, 5).map((e) => (
              <p key={e.userId} className="between">
                {e.rank}. {e.userName}
                <b>{e.points} pts</b>
              </p>
            ))}
            {!s.leaderboardData.leaderboard.length && (
              <p>Make the first prediction to get on the board.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
