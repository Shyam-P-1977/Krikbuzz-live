import { useContext, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChartNoAxesColumn,
  Check,
  CircleDot,
  Flame,
  Hand,
  Radio,
  Target,
  Users,
  Zap,
} from "lucide-react";
import { Flag, Stadium } from "./Common.jsx";
import { Ball } from "./ScoreDetails.jsx";
import { partnership, winEstimate } from "../liveStats.js";

export function Broadcast({ compact = false }) {
  const { match: m, wsStatus, ballFlash, balls } = useContext(Stadium);
  const batting = m["innings" + m.innings],
    end = m.status === "completed";
  const chance = winEstimate(m);
  const mum = batting.battingTeamShort === "MUM" ? chance : 100 - chance;
  const live = m.status === "live" && wsStatus === "connected";
  const pair = partnership(balls, m);
  return (
    <section
      className={"broadcast" + (compact ? " compact-score" : "")}
      aria-label="Live scoreboard"
    >
      <span className="sr-only" aria-live="polite">
        {batting.battingTeamName} {batting.totalRuns} for {batting.wickets}{" "}
        after {batting.overs} overs.
      </span>
      <div className="board-head">
        <span className={live ? "on-air" : ""}>
          <Radio size={16} />{" "}
          {end
            ? "Result"
            : m.status === "paused"
              ? "Paused"
              : live
                ? "Live"
                : "Last score"}
        </span>
        <span>
          {m.format} · Game {m.gameNumber}
        </span>
        <span>Innings {m.innings} of 2</span>
      </div>
      <div className="board-teams">
        {[m.teamA, m.teamB].map((team) => {
          const code = team.shortName;
          const inn = code === m.innings1.battingTeamShort ? 1 : 2;
          const score = m["innings" + inn],
            battingNow = inn === m.innings && !end;
          return (
            <div key={code} className={"board-team " + code}>
              <a href={"#/teams/" + code}>
                <Flag code={code} />
                <span>
                  {code}
                  <em>{team.name}</em>
                </span>
              </a>
              <div className="score-big">
                {inn > m.innings ? (
                  <span className="waiting">Yet to bat</span>
                ) : (
                  <>
                    <b key={score.totalRuns + "-" + score.wickets}>
                      {score.totalRuns}/{score.wickets}
                    </b>
                    <small>{score.overs} ov</small>
                  </>
                )}
              </div>
              {battingNow && <span className="bat-marker">Batting</span>}
            </div>
          );
        })}
        <div className="versus" aria-hidden>
          VS
        </div>
      </div>
      <div className="board-note">
        {end ? (
          m.resultText
        ) : m.chase ? (
          <>
            {batting.battingTeamShort} need{" "}
            <strong>{m.chase.runsNeeded}</strong> from{" "}
            <strong>{m.chase.ballsRemaining}</strong> balls
          </>
        ) : (
          <>
            {batting.battingTeamShort} batting first ·{" "}
            {m.maxOvers * 6 - batting.legalBalls} balls left
          </>
        )}
        <small>
          CRR {batting.runRate}
          {m.chase &&
            !end &&
            "  ·  RRR " + m.chase.requiredRunRate + "  ·  Target " + m.target}
        </small>
      </div>
      {!compact && (
        <div
          className="probability"
          title="Estimated from scoring pace, wickets in hand and balls remaining."
        >
          <div>
            <b>MUM {mum}%</b>
            <span>
              <Activity size={15} /> {end ? "Final result" : "Win estimate"}
            </span>
            <b>{100 - mum}% BLR</b>
          </div>
          <div className="split-track" aria-hidden>
            <span
              style={{
                width: mum + "%",
                borderWidth: mum === 0 || mum === 100 ? 0 : 2,
              }}
            />
          </div>
        </div>
      )}
      {ballFlash && (
        <div
          key={ballFlash.seq}
          className={"flash " + ballFlash.type}
          role="status"
        >
          <b>{ballFlash.headline}</b> {ballFlash.detail}
        </div>
      )}
      {!compact && !end && (
        <div className="board-partners">
          <div className="partners">
            <span>
              <Users size={15} /> Partnership
            </span>
            <b>
              {pair.runs} ({pair.legal})
            </b>
            <meter
              min="0"
              max={Math.max(30, Math.ceil(pair.runs / 30) * 30)}
              value={pair.runs}
              aria-label="Partnership runs"
            />
          </div>
          {m.currentBatters.map((p) => (
            <div key={p.name}>
              <span>
                {p.name}
                {p.name === m.strikerName && <b aria-label="On strike"> *</b>}
              </span>
              <b>
                {p.runs} <small>({p.balls})</small>
              </b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Countdown({ running, seq }) {
  const [seconds, setSeconds] = useState(2);
  useEffect(() => {
    if (!running) return;
    setSeconds(2);
    const tick = setTimeout(() => setSeconds(1), 1000);
    const wait = setTimeout(() => setSeconds(0), 2000);
    return () => {
      clearTimeout(tick);
      clearTimeout(wait);
    };
  }, [seq, running]);
  if (!running) return null;
  return (
    <span className="next-ball">
      <i className={seconds ? "ticking" : ""} key={seq} />
      Next ball {seconds ? seconds + "s" : "…"}
    </span>
  );
}

export function ThisOver() {
  const { match: m, wsStatus, balls } = useContext(Stadium);
  const last = balls.at(-1);
  const justFinished =
    !m.currentOverBalls.length &&
    last?.innings === m.innings &&
    last?.gameId === m.currentGameId;
  const list = justFinished
    ? balls.filter((b) => b.innings === m.innings && b.over === last.over)
    : m.currentOverBalls;
  const legal = list.filter((b) => b.isLegal).length;
  const done = m.status === "completed";
  const currentBowler = m.currentBowler;
  return (
    <section className="panel over-card" aria-label="This over">
      <div className="section-head">
        <h2>
          <CircleDot size={19} />
          {justFinished ? "Last over" : "This over"}{" "}
          <small>
            {" "}
            {justFinished ? last.over : m.currentOver} / {m.maxOvers}
          </small>
        </h2>
        <Countdown
          seq={m.latestSeq}
          running={m.status === "live" && wsStatus === "connected"}
        />
      </div>
      <div className="over-line">
        <div className="slots" role="group" aria-label="Deliveries">
          {list.map((b) => {
            const Icon = b.isWicket
              ? Target
              : b.batterRuns === 6
                ? Zap
                : b.batterRuns === 4
                  ? ArrowUpRight
                  : null;
            return (
              <span
                className="slot"
                key={b.seq}
                role="img"
                aria-label={b.summaryText}
              >
                <Ball ball={b} />
                {Icon && <Icon size={13} aria-hidden="true" />}
              </span>
            );
          })}
          {!done &&
            Array.from({ length: 6 - legal }, (_, i) => (
              <span
                key={"slot-" + i}
                className={"slot vacant" + (!i ? " next" : "")}
                aria-hidden
              >
                {legal + i + 1}
              </span>
            ))}
        </div>
        <b>{list.reduce((n, b) => n + b.runs, 0)} runs</b>
      </div>
      <div className="bowler-line">
        <span>
          {justFinished ? "Next bowler" : "Bowling"} ·{" "}
          <b>{m.currentBowlerName}</b> {currentBowler?.wickets}/
          {currentBowler?.runsConceded} ({currentBowler?.overs})
        </span>
        <small>seq #{m.latestSeq}</small>
      </div>
      {!list.length && last && <small>Last ball · {last.summaryText}</small>}
    </section>
  );
}

const reactions = [
  ["clap", "Shot!", Hand],
  ["fire", "Fire!", Flame],
  ["six", "Six!", Zap],
  ["wicket", "Wicket!", Target],
];
export function Reactions() {
  const {
    activeBurst,
    reactions: counts,
    handleSendReaction,
  } = useContext(Stadium);
  return (
    <div className="react-strip" role="group" aria-label="Fan reactions">
      {reactions.map(([kind, name, Icon]) => (
        <button
          type="button"
          key={kind}
          className={"react-" + kind}
          onClick={() => handleSendReaction(kind)}
        >
          <Icon size={18} />
          <span>{name}</span>
          <b>{counts[kind]}</b>
        </button>
      ))}
      {activeBurst && (
        <span
          className="reaction-burst-pill"
          role="status"
          key={activeBurst.ts}
        >
          {activeBurst.label}
        </span>
      )}
    </div>
  );
}

export function FanPoll() {
  const { user, poll, vote, setAuthModalMode, match } = useContext(Stadium);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closed = match.status === "completed";
  const total = poll?.total || 0;
  const mum = total ? Math.round((100 * poll.counts.MUM) / total) : 0;
  async function pick(team) {
    if (!user) return setAuthModalMode("login");
    setBusy(true);
    setError("");
    try {
      await vote(team);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel poll" aria-label="Live fan poll">
      <div className="section-head">
        <h2>
          <ChartNoAxesColumn size={19} />
          Fan poll
        </h2>
        <small aria-live="polite">
          {total} {total === 1 ? "vote" : "votes"}
        </small>
      </div>
      <p>Who wins this game?</p>
      <div className="poll-options">
        {["MUM", "BLR"].map((code, i) => (
          <button
            key={code}
            aria-pressed={poll?.myVote === code}
            disabled={busy || !!poll?.myVote || closed}
            onClick={() => pick(code)}
          >
            <Flag code={code} />
            {code} {poll?.myVote === code && <Check size={15} />}
            <b>{i && total ? 100 - mum : mum}%</b>
          </button>
        ))}
      </div>
      <div
        className={"split-track" + (!total ? " empty-vote" : "")}
        aria-hidden
      >
        <span style={{ width: mum + "%" }} />
      </div>
      <small>
        {closed
          ? "Poll closed"
          : poll?.myVote
            ? "You picked " + poll.myVote
            : user
              ? "One vote per game"
              : "Sign in to vote"}
      </small>
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function RankingCard() {
  const {
    leaderboardData: { leaderboard },
    user,
  } = useContext(Stadium);
  return (
    <section className="panel detail side-column">
      <div className="section-head">
        <h2>Top predictors</h2>
        <a className="see-all" href="#/match/demo/predict">
          View all
          <ArrowUpRight size={15} />
        </a>
      </div>
      {leaderboard.slice(0, 5).map((e) => (
        <p key={e.userId} className="between">
          <span>
            #{e.rank} · {e.userName}
            {user?.id === e.userId ? " (You)" : ""}
          </span>
          <b>{e.points} pts</b>
        </p>
      ))}
      {!leaderboard.length && (
        <p>Make the first prediction to get on the board.</p>
      )}
    </section>
  );
}
