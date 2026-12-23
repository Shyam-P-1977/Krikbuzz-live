import { useContext, useLayoutEffect, useRef, useState } from "react";
import { ShieldCheck, BadgeCheck, TriangleAlert, Info } from "lucide-react";
import { postChatMessage, verifyChatMessage } from "../api.js";
import { Stadium } from "./Common.jsx";
import { Reactions } from "./Broadcast.jsx";

const QUICK_CHEERS = [
  "Brilliant batting! 🏏",
  "Six coming next ball! 🔥",
  "Need a wicket now! 🎯",
  "What a thriller! ⚡",
];

function formatLocalTime(isoDate) {
  if (!isoDate) return "";
  try {
    return new Date(isoDate).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function getInitial(name) {
  const clean = String(name || "F").trim();
  return clean ? clean[0].toUpperCase() : "F";
}

const receiptTypes = {
  verified: ["Verified", BadgeCheck],
  inaccurate: ["Off", TriangleAlert],
  unverifiable: ["Unverifiable", Info],
};
function Verify({ msg }) {
  const { applyReceipt } = useContext(Stadium);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function check() {
    setBusy(true);
    setError("");
    try {
      applyReceipt(await verifyChatMessage(msg.matchId, msg._id));
    } catch (err) {
      setError(err.message || "Could not check this message.");
    } finally {
      setBusy(false);
    }
  }
  const f = msg.factCheck;
  const [label, Icon] = receiptTypes[f?.status] || [];
  return (
    <div className="chat-check" aria-live="polite">
      {f ? (
        <div className={"fact-check-receipt " + f.status}>
          <strong>
            <Icon size={16} />
            {label}
          </strong>
          <span>{f.summary}</span>
          <small>
            as of seq #{f.checkedAtSeq} · Checked by {f.checkedBy}
          </small>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="verify-btn"
            disabled={busy}
            onClick={check}
          >
            <ShieldCheck size={16} />
            {busy ? "Checking..." : "Verify"}
          </button>
          {error && <span role="alert">{error}</span>}
        </>
      )}
    </div>
  );
}

export default function ChatTab({
  matchId,
  messages,
  user,
  draft,
  onDraftChange,
  onMessageCreated,
  onOpenAuth,
}) {
  const listRef = useRef(null);
  const { leaderboardData, match } = useContext(Stadium);
  const completed = match.overByOver.filter((o) => o.completed).at(-1);
  const cheers = completed
    ? [
        "Last over went for " + completed.runs + " runs",
        ...QUICK_CHEERS.slice(0, 3),
      ]
    : QUICK_CHEERS;
  const ranks = new Map(
    leaderboardData.leaderboard.map((e) => [e.userId, e.rank]),
  );
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const previousLast = useRef(messages.at(-1)?._id);

  useLayoutEffect(() => {
    const el = listRef.current;
    const previousIndex = messages.findIndex(
      (m) => m._id === previousLast.current,
    );
    const added = messages.length - previousIndex - 1;
    previousLast.current = messages.at(-1)?._id;

    if (!el) return;
    if (isScrolledUp) {
      if (added > 0) {
        setUnreadCount((c) => c + added);
      }
      return;
    }

    el.scrollTop = el.scrollHeight;
  }, [messages, isScrolledUp]);

  function handleScroll() {
    const el = listRef.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const up = gap > 48;
    setIsScrolledUp(up);
    if (!up) {
      setUnreadCount(0);
    }
  }

  function jumpToLatest() {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
    setIsScrolledUp(false);
    setUnreadCount(0);
  }

  function handleQuickCheer(cheer) {
    const current = draft.trim();
    const next = current ? `${current} ${cheer}` : cheer;
    onDraftChange(next.slice(0, 300));
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!user) {
      onOpenAuth("login");
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;

    setError("");
    setSending(true);
    try {
      const res = await postChatMessage(matchId, trimmed);
      if (draft === draftRef.current) onDraftChange("");
      onMessageCreated(res.message);
      setIsScrolledUp(false);
      setUnreadCount(0);
    } catch (err) {
      // Keep draft intact so the fan can revise or retry after 422/429
      setError(err.message || "Could not send message");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Reactions />
      <section className="panel chat-panel" aria-label="Fan chat">
        <div className="section-head">
          <div>
            <p className="eyebrow">Live Stadium Chat</p>
            <h2 className="section-title">Fan Room</h2>
          </div>
          <span className="muted-small">5 messages per 10s · Moderated</span>
        </div>

        <div className="chat-body-wrap">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <p className="muted-text">
                No messages yet for this match. Say hello to the stadium!
              </p>
            </div>
          ) : (
            <ul
              ref={listRef}
              onScroll={handleScroll}
              className="chat-list"
              aria-live="polite"
              aria-label="Chat messages"
              tabIndex={0}
            >
              {messages.map((msg) => {
                const isMe = user && msg.userId === user.id;
                const rank = ranks.get(msg.userId);
                return (
                  <li
                    key={
                      msg._id || `${msg.userId}-${msg.createdAt}-${msg.text}`
                    }
                    className={`chat-item ${isMe ? "chat-item-me" : ""}`}
                  >
                    <div className="chat-item-head">
                      <span className="chat-sender">
                        <span
                          className={
                            "chat-avatar avatar-" +
                            (parseInt(msg.userId?.slice(-2), 16) % 4)
                          }
                          aria-hidden="true"
                        >
                          {getInitial(msg.userName)}
                        </span>
                        <span className="chat-sender-name">{msg.userName}</span>
                        {rank && (
                          <b
                            className="chat-rank"
                            aria-label={"Predictor rank " + rank}
                          >
                            #{rank}
                          </b>
                        )}
                        {msg.userRole === "admin" && (
                          <span className="admin-tag">Admin</span>
                        )}
                      </span>
                      <time className="chat-time" dateTime={msg.createdAt}>
                        {formatLocalTime(msg.createdAt)}
                      </time>
                    </div>
                    <p className="chat-text">{msg.text}</p>
                    <Verify msg={msg} />
                  </li>
                );
              })}
            </ul>
          )}

          {isScrolledUp && (
            <button
              type="button"
              className="btn-jump-latest"
              onClick={jumpToLatest}
            >
              Jump to latest{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </button>
          )}
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {user ? (
          <div className="chat-composer-wrap">
            <div className="quick-cheers" aria-label="Quick cheer presets">
              {cheers.map((cheer) => (
                <button
                  key={cheer}
                  type="button"
                  className="cheer-chip"
                  onClick={() => handleQuickCheer(cheer)}
                >
                  {cheer}
                </button>
              ))}
            </div>

            <form className="chat-composer" onSubmit={handleSend}>
              <label htmlFor="chat-input" className="sr-only">
                Chat message
              </label>
              <input
                id="chat-input"
                type="text"
                className="chat-input"
                placeholder="Cheer for your team..."
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                maxLength={300}
              />
              <button
                type="submit"
                className="btn btn-primary chat-send-btn"
                disabled={sending || !draft.trim()}
              >
                {sending ? "Sending..." : "Send"}
              </button>
            </form>
          </div>
        ) : (
          <div className="auth-callout compact">
            <p>Sign in as a fan to post in live chat.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenAuth("login")}
            >
              Sign In to Chat
            </button>
          </div>
        )}
      </section>
    </>
  );
}
