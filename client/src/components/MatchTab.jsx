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
import { Empty, Stadium } from "./Common.jsx";
import {
  Broadcast,
  FanPoll,
  Reactions,
  ThisOver,
  RankingCard,
} from "./Broadcast.jsx";
import {
  Radio,
  Volume2,
  VolumeX,
  Crosshair,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import { navigateTabs } from "../tabs.js";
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

const sections = [
  ["Match", Radio],
  ["Predict", Crosshair],
  ["Chat", MessageSquare],
  ["Ask", Sparkles],
];
export default function MatchTab({ tab, onTabClick }) {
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
  const predictor = (
    <PredictTab
      key={m.currentGameId}
      match={m}
      user={s.user}
      leaderboardData={s.leaderboardData}
      onPredictionSaved={s.handlePredictionSaved}
      onOpenAuth={s.setAuthModalMode}
      compact={active !== "predict"}
    />
  );
  return (
    <div className="page live-page">
      <div className="stadium-head">
        <div>
          <h1 className="match-title">{m.title}</h1>
          <div className="match-caption">
            <b className={"conn-" + s.wsStatus}>{s.wsStatus}</b>
            <span>{m.venue} · T5 simulation</span>
            <time>{s.lastUpdatedText}</time>
          </div>
        </div>
        <button
          className="sound-control"
          aria-label={
            "Stadium sound " + (s.soundOn ? "On" : "Off") + " and haptics"
          }
          aria-pressed={s.soundOn}
          onClick={s.toggleSound}
          title="Stadium sound and haptics for sixes and wickets"
        >
          {s.soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          <span>Stadium sound</span> {s.soundOn ? "On" : "Off"}
        </button>
      </div>
      {s.soundError && <p role="status">{s.soundError}</p>}
      <div
        className="live-tabs"
        role="tablist"
        aria-label="Match centre"
        onKeyDown={navigateTabs}
      >
        {sections.map(([name, Icon]) => {
          const id = name.toLowerCase(),
            selected = id === active;
          return (
            <a
              key={id}
              id={"tab-" + id}
              role="tab"
              className={"nav-tab" + (selected ? " selected" : "")}
              href={"#/match/demo/" + id}
              onClick={onTabClick}
              aria-controls="stadium-content"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
            >
              <Icon size={18} aria-hidden="true" />
              {name}
            </a>
          );
        })}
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
      <div
        className="live-grid"
        role="tabpanel"
        id="stadium-content"
        aria-labelledby={"tab-" + active}
        tabIndex={0}
      >
        <div className="live-main stack">
          <Broadcast compact={active !== "match"} />
          {active === "match" && (
            <>
              <ThisOver />
              <Reactions />
              <a
                className="mobile-predict btn btn-primary"
                href="#/match/demo/predict"
              >
                <Crosshair size={17} />{" "}
                {m.predictTarget.locked
                  ? "View your predictions"
                  : "Predict over " + m.predictTarget.over}
              </a>
              <ScoreDetails
                codes={[
                  m.innings1.battingTeamShort,
                  m.innings2.battingTeamShort,
                ]}
                scores={[m.innings1, m.innings === 2 ? m.innings2 : null]}
                balls={s.balls}
                active={m.innings}
                limit={m.maxOvers}
                oversData={m.overByOver}
              />
              {m.innings1Highlights.length > 0 && (
                <section className="panel detail">
                  <h2>Innings highlights</h2>
                  {[...m.innings1Highlights, ...m.innings2Highlights].map(
                    (t, i) => (
                      <p key={i}>{t}</p>
                    ),
                  )}
                </section>
              )}
            </>
          )}
          {active === "predict" && predictor}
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
          {active === "ask" && (
            <AskTab
              matchId="demo"
              gameId={m.currentGameId}
              balls={s.balls}
              maxOvers={m.maxOvers}
            />
          )}
        </div>
        <aside className="fan-rail stack">
          {active !== "predict" && (
            <div className="side-column">{predictor}</div>
          )}
          <FanPoll key={m.currentGameId} />
          {active === "predict" ? <ThisOver /> : <RankingCard />}
          {active !== "match" && active !== "chat" && <Reactions />}
        </aside>
      </div>
    </div>
  );
}
