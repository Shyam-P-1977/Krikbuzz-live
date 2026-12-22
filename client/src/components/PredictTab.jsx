import { useState } from "react";
import { Flame, Crosshair, Award, Trophy, ArrowUpRight } from "lucide-react";
import { submitPrediction } from "../api.js";

const BUCKETS = [
  { id: "0-5", label: "0–5 Runs", hint: "Quiet over" },
  { id: "6-10", label: "6–10 Runs", hint: "Balanced over" },
  { id: "11+", label: "11+ Runs", hint: "Big over" },
];

function formatMedal(rank) {
  if (rank === 1) return "🥇 #1";
  if (rank === 2) return "🥈 #2";
  if (rank === 3) return "🥉 #3";
  return `#${rank}`;
}

export default function PredictTab({
  match,
  user,
  leaderboardData,
  onPredictionSaved,
  onOpenAuth,
  compact = false,
}) {
  const [submittingBucket, setSubmittingBucket] = useState("");
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  if (!match) {
    return (
      <section className="panel">
        <p className="muted-text">Loading prediction market...</p>
      </section>
    );
  }

  const target = match.predictTarget || {
    innings: match.innings,
    over: match.currentOver,
    locked: true,
    reason: "Loading over status...",
  };

  const myPredictions = (leaderboardData?.myPredictions || []).filter(
    (p) => p.gameId === match.currentGameId,
  );
  const currentPrediction = myPredictions.find(
    (p) =>
      p.gameId === match.currentGameId &&
      p.innings === target.innings &&
      p.over === target.over,
  );
  const totalPoints = leaderboardData?.currentUserEntry?.points ?? 0;
  const legalInCurrentOver = match.currentOverBalls.filter(
    (b) => b.isLegal,
  ).length;
  const overProgressPct = Math.round((legalInCurrentOver / 6) * 100);

  async function handlePredict(bucket) {
    if (!user) {
      onOpenAuth("login");
      return;
    }

    setError("");
    setStatusMessage("");
    setSubmittingBucket(bucket);

    try {
      const res = await submitPrediction(match.matchId, {
        gameId: match.currentGameId,
        innings: target.innings,
        over: target.over,
        bucket,
      });
      setStatusMessage(
        `Locked in "${bucket}" for Innings ${target.innings}, Over ${target.over}!`,
      );
      onPredictionSaved(res.prediction);
    } catch (err) {
      setError(err.message || "Could not submit prediction");
    } finally {
      setSubmittingBucket("");
    }
  }

  const isDisabled = Boolean(
    target.locked || currentPrediction || submittingBucket,
  );

  const { fanStats, currentUserRank: rank, leaderboard } = leaderboardData;
  const next = rank > 1 ? leaderboard[rank - 2] : null;
  const badges = [
    [fanStats?.best > 0, "Exact Over Call", "Call an over exactly"],
    [fanStats?.best >= 3, "Hot Streak ×3", "Make three exact calls in a row"],
    [fanStats?.boundaryHunter, "Boundary Hunter", "Correctly predict 11+ runs"],
  ];
  return (
    <div className={"predict-stack" + (compact ? " mini-predict" : "")}>
      <section className="panel" aria-label="Over prediction">
        <div className="section-head">
          <h2>
            <Crosshair size={20} />
            Predict the over
          </h2>
          <span
            className={
              "lock-pill " + (target.locked ? "lock-closed" : "lock-open")
            }
          >
            {target.locked
              ? "Locked"
              : currentPrediction
                ? "Submitted"
                : "Open"}
          </span>
        </div>
        <p className="predict-prompt">
          {match["innings" + target.innings].battingTeamShort} · Innings{" "}
          {target.innings} · Over {target.over}
        </p>
        <p className="muted-text">
          {target.locked ? target.reason : "How many runs will they score?"}
        </p>
        <div className="lock-meter-wrap" aria-label="Current over progress">
          <div className="chase-bar-track">
            <div
              className="chase-bar-fill"
              style={{ width: overProgressPct + "%" }}
            />
          </div>
          <div className="lock-meter-meta">
            <span>Locks on the first ball</span>
            <span>{legalInCurrentOver}/6 this over</span>
          </div>
        </div>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {statusMessage && (
          <div className="alert alert-success" role="status" aria-live="polite">
            {statusMessage}
          </div>
        )}

        <div
          className="bucket-grid"
          role="group"
          aria-label="Prediction run buckets"
        >
          {BUCKETS.map((b) => {
            const isSelected = currentPrediction?.bucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                className={`bucket-btn ${isSelected ? "bucket-selected" : ""}`}
                disabled={isDisabled}
                onClick={() => handlePredict(b.id)}
              >
                <span className="bucket-range">{b.label}</span>
                <span className="bucket-hint">
                  {submittingBucket === b.id
                    ? "Submitting..."
                    : isSelected
                      ? "Your Pick ✓"
                      : b.hint}
                </span>
              </button>
            );
          })}
        </div>

        <p className="scoring-rules">
          <b>+10</b> exact · <b>+3</b> adjacent · <b>0</b> miss
        </p>
        {!user && (
          <button
            type="button"
            className="btn btn-primary login-pick"
            onClick={() => onOpenAuth("login")}
          >
            Sign in to predict
          </button>
        )}
        {compact && (
          <a className="see-all" href="#/match/demo/predict">
            Predictions & badges <ArrowUpRight size={16} />
          </a>
        )}
        {user && (
          <>
            <div className="my-predict-summary">
              <div className="summary-stat">
                <span className="muted-small">Your Points</span>
                <strong>{totalPoints} pts</strong>
              </div>
              <div className="summary-stat">
                <span className="muted-small">Your Rank</span>
                <strong>
                  {leaderboardData?.currentUserRank
                    ? `#${leaderboardData.currentUserRank}`
                    : "Unranked"}
                </strong>
              </div>
              <div className="summary-stat">
                <span className="muted-small">Exact streak</span>
                <strong>
                  <Flame size={15} /> ×{fanStats?.streak ?? 0}
                </strong>
              </div>
            </div>
            {next && (
              <p className="rank-goal">
                You need +{next.points - totalPoints + 1} pts to overtake #
                {next.rank}!
              </p>
            )}
            {rank === 1 && (
              <p className="rank-goal">You’re leading the leaderboard!</p>
            )}
            {!compact && (
              <div className="achievements">
                <h3>
                  <Award size={18} /> Fan badges
                </h3>
                {badges.map(([earned, name, goal]) => (
                  <div key={name} className={earned ? "earned" : ""}>
                    <Trophy size={16} />
                    <b>{name}</b>
                    <span>{earned ? "Earned" : goal}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {!compact && myPredictions.length > 0 && (
          <div className="recent-picks">
            <h3 className="section-mini-title">Your Picks (Current Game)</h3>
            <ul className="picks-list">
              {myPredictions.map((p) => (
                <li key={`${p.innings}-${p.over}`} className="pick-row">
                  <span>
                    Inn {p.innings} · Over {p.over}: <strong>{p.bucket}</strong>
                  </span>
                  <span
                    className={
                      p.settled && p.pointsAwarded > 0 ? "pick-won" : ""
                    }
                  >
                    {p.settled
                      ? `Actual ${p.actualRuns} (${p.actualBucket}) · +${p.pointsAwarded} pts`
                      : "Pending settlement"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!compact && (
        <section className="panel" aria-label="Live leaderboard">
          <div className="section-head">
            <h2 className="section-title">Live Leaderboard</h2>
            {user && leaderboardData?.currentUserRank && (
              <span className="rank-chip">
                Your Rank: #{leaderboardData.currentUserRank}
              </span>
            )}
          </div>

          {!leaderboardData?.leaderboard ||
          leaderboardData.leaderboard.length === 0 ? (
            <p className="muted-text">
              No settled predictions yet. Predict the next over to get on the
              board!
            </p>
          ) : (
            <ol className="leaderboard-list">
              {leaderboardData.leaderboard.map((entry) => {
                const isMe = user && entry.userId === user.id;
                return (
                  <li
                    key={entry.userId}
                    className={`leaderboard-row ${isMe ? "leaderboard-me" : ""}`}
                  >
                    <div className="lb-left">
                      <span className="lb-rank">{formatMedal(entry.rank)}</span>
                      <span className="lb-name">
                        {entry.userName}
                        {isMe ? " (You)" : ""}
                      </span>
                    </div>
                    <div className="lb-right">
                      <strong>{entry.points} pts</strong>
                      <span className="muted-small">
                        {entry.exactHits} exact · {entry.predictionsCount} picks
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
