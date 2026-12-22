import { useState } from "react";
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

  const myPredictions = leaderboardData?.myPredictions || [];
  const currentPrediction = myPredictions.find(
    (p) =>
      p.gameId === match.currentGameId &&
      p.innings === target.innings &&
      p.over === target.over,
  );
  const totalPoints = leaderboardData?.currentUserEntry?.points ?? 0;
  const activeInn = match.innings === 1 ? match.innings1 : match.innings2;
  const legalInCurrentOver = (activeInn?.legalBalls || 0) % 6;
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

  return (
    <div className="predict-stack">
      <section className="panel" aria-label="Over prediction">
        <div className="section-head">
          <div>
            <p className="eyebrow">Next Over Predictor</p>
            <h2 className="section-title">
              Innings {target.innings} · Over {target.over}
            </h2>
          </div>
          <span
            className={`lock-pill ${target.locked ? "lock-closed" : "lock-open"}`}
          >
            {target.locked
              ? "🔒 Locked"
              : currentPrediction
                ? "✓ Submitted"
                : "🟢 Open"}
          </span>
        </div>

        <p className="muted-text">{target.reason}</p>

        <div className="lock-meter-wrap" aria-label="Current over progress">
          <div className="lock-meter-meta">
            <span>Current Over {match.currentOver} progress</span>
            <span>{legalInCurrentOver}/6 legal balls</span>
          </div>
          <div className="chase-bar-track">
            <div
              className="chase-bar-fill"
              style={{ width: `${overProgressPct}%` }}
            />
          </div>
        </div>

        <p className="scoring-rules">
          Scoring: <strong>10 pts</strong> exact bucket · <strong>3 pts</strong>{" "}
          adjacent bucket · <strong>0 pts</strong> otherwise. Locks on first
          delivery (including wides &amp; no-balls).
        </p>

        {!user && (
          <div className="auth-callout">
            <p>
              Sign in as a fan to submit predictions and climb the leaderboard.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenAuth("login")}
            >
              Sign In / Sign Up to Predict
            </button>
          </div>
        )}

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

        {user && (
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
              <span className="muted-small">This Over Pick</span>
              <strong>
                {currentPrediction ? currentPrediction.bucket : "None"}
              </strong>
            </div>
          </div>
        )}

        {myPredictions.length > 0 && (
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
    </div>
  );
}
