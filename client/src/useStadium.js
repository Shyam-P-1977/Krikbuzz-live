import { useEffect, useRef, useState } from "react";
import {
  buildWebSocketUrl,
  fetchChatMessages,
  fetchCurrentUser,
  fetchMatches,
  fetchReactions,
  sendReaction,
  simulateMatchControl,
  TOKEN_STORAGE_KEY,
} from "./api.js";

import useFans from "./useFans.js";
import useEffects from "./useEffects.js";
import { celebration } from "./liveStats.js";

const SNAPSHOT_STORAGE_KEY = "krikbuzz_last_snapshot";
const MATCH_ID = "demo";

const DEFAULT_REACTIONS = { clap: 0, fire: 0, six: 0, wicket: 0 };

function loadCachedSnapshot() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function useStadium() {
  const [cached] = useState(loadCachedSnapshot);

  const [match, setMatch] = useState(cached?.match || null);
  const [balls, setBalls] = useState(cached?.balls || []);
  const [lastUpdatedText, setLastUpdatedText] = useState(
    cached?.updatedText || "",
  );
  const [wsStatus, setWsStatus] = useState("reconnecting");
  const [loadError, setLoadError] = useState("");

  const [user, setUser] = useState(null);
  const [authModalMode, setAuthModalMode] = useState(null);

  const fans = useFans(user, match?.currentGameId, wsStatus);
  function applyReceipt({ messageId, factCheck }) {
    setChatMessages((prev) =>
      prev.map((m) => (m._id === messageId ? { ...m, factCheck } : m)),
    );
  }
  const { refreshLeaderboard, updatePoll } = fans;
  const effects = useEffects();
  const { playEvent } = effects;
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");

  const [reactions, setReactions] = useState(DEFAULT_REACTIONS);
  const [activeBurst, setActiveBurst] = useState(null);
  const [ballFlash, setBallFlash] = useState(null);

  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const [wicketToast, setWicketToast] = useState("");

  const lastSeqRef = useRef(cached?.match?.latestSeq || 0);
  const hasConnectedOnceRef = useRef(false);
  const currentGameIdRef = useRef(cached?.match?.currentGameId || "");
  const wicketAlertsRef = useRef(false);
  const wsRef = useRef(null);
  const flashTimerRef = useRef(null);
  const burstTimerRef = useRef(null);

  useEffect(() => {
    wicketAlertsRef.current = wicketAlertsEnabled;
  }, [wicketAlertsEnabled]);

  useEffect(() => {
    if (!match) return;
    currentGameIdRef.current = match.currentGameId;
    if (
      typeof match.latestSeq === "number" &&
      match.latestSeq > lastSeqRef.current
    ) {
      lastSeqRef.current = match.latestSeq;
    }
    try {
      localStorage.setItem(
        SNAPSHOT_STORAGE_KEY,
        JSON.stringify({
          match,
          balls,
          updatedText: lastUpdatedText,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [match, balls, lastUpdatedText]);

  function triggerBallFlash(ball, snapshot) {
    const flash = celebration(ball, snapshot);
    clearTimeout(flashTimerRef.current);
    setBallFlash(flash);
    if (flash)
      flashTimerRef.current = setTimeout(() => setBallFlash(null), 1750);
  }

  function triggerReactionBurst(kind) {
    const labels = {
      clap: "🏏 Top Shot!",
      fire: "🔥 Stadium On Fire!",
      six: "💥 Send It Over!",
      wicket: "🎯 Big Wicket Appeal!",
    };
    clearTimeout(burstTimerRef.current);
    setActiveBurst({
      kind,
      label: labels[kind] || "🙌 Cheer!",
      ts: Date.now(),
    });
    burstTimerRef.current = setTimeout(() => setActiveBurst(null), 1600);
  }

  // Restore session and load initial REST data
  useEffect(() => {
    let ignore = false;

    async function bootstrap() {
      const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (savedToken) {
        try {
          const me = await fetchCurrentUser(savedToken);
          if (!ignore) setUser(me.user);
        } catch (err) {
          if (err.status === 401) localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
      }

      try {
        const [matchesRes, reactRes] = await Promise.all([
          fetchMatches(),
          fetchReactions(MATCH_ID).catch(() => ({ counts: DEFAULT_REACTIONS })),
        ]);

        if (ignore) return;
        const initialMatch = matchesRes.matches?.find(
          (m) => m.matchId === MATCH_ID,
        );
        if (initialMatch && !hasConnectedOnceRef.current) {
          setMatch(initialMatch);
          currentGameIdRef.current = initialMatch.currentGameId;
          if (initialMatch.latestSeq > lastSeqRef.current) {
            lastSeqRef.current = initialMatch.latestSeq;
          }
        }

        if (reactRes?.counts) setReactions(reactRes.counts);
        setLoadError("");
      } catch (err) {
        if (!ignore) {
          setLoadError(
            err.message ||
              "Unable to reach live server. Showing last cached score.",
          );
        }
      }
    }

    bootstrap();
    return () => {
      ignore = true;
    };
  }, []);

  // Refresh receipts and messages missed during an offline interval. Socket
  // updates that arrive while the HTTP request is in flight take precedence.
  useEffect(() => {
    if (wsStatus !== "connected") return;
    let active = true;
    fetchChatMessages(MATCH_ID)
      .then(({ messages }) => {
        if (!active) return;
        setChatMessages((prev) => {
          const byId = new Map(messages.map((m) => [m._id, m]));
          for (const m of prev)
            if (!byId.get(m._id)?.factCheck) byId.set(m._id, m);
          return [...byId.values()]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .slice(-80);
        });
      })
      .catch(() => {
        if (active) setLoadError("Unable to load the chat history.");
      });
    return () => {
      active = false;
    };
  }, [wsStatus]);

  // Live WebSocket stream with automatic reconnect & since=<lastSeq> replay
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer = null;
    let attempt = 0;

    function connect() {
      if (cancelled) return;
      const since = hasConnectedOnceRef.current ? lastSeqRef.current : null;
      let replaying = since !== null;
      const url = buildWebSocketUrl(MATCH_ID, since);

      setWsStatus(navigator.onLine === false ? "offline" : "reconnecting");
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        hasConnectedOnceRef.current = true;
        setWsStatus("connected");
        setLoadError("");
      };

      ws.onmessage = (event) => {
        if (cancelled || wsRef.current !== ws) return;
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        if (payload.type === "snapshot") {
          if (payload.match) {
            setMatch(payload.match);
            currentGameIdRef.current = payload.match.currentGameId;
          }
          if (Array.isArray(payload.balls)) {
            const sorted = [...payload.balls].sort((a, b) => a.seq - b.seq);
            setBalls(sorted);
          }
          if (typeof payload.latestSeq === "number") {
            lastSeqRef.current = payload.latestSeq;
          }
          setLastUpdatedText(
            new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
          );
          return;
        }

        if (payload.type === "ball" && payload.ball) {
          const incomingBall = payload.ball;
          const ballSeq = payload.seq ?? incomingBall.seq;
          const isNewSeq =
            typeof ballSeq === "number" && ballSeq > lastSeqRef.current;

          if (typeof ballSeq === "number") {
            lastSeqRef.current = Math.max(lastSeqRef.current, ballSeq);
          }

          if (payload.match) {
            setMatch(payload.match);
            currentGameIdRef.current = payload.match.currentGameId;
          }

          setBalls((prev) => {
            const activeGameId =
              payload.match?.currentGameId || incomingBall.gameId;
            const sameGamePrev =
              prev.length > 0 && prev[0].gameId === activeGameId ? prev : [];

            if (sameGamePrev.some((b) => b.seq === incomingBall.seq)) {
              return sameGamePrev;
            }
            return [...sameGamePrev, incomingBall].sort(
              (a, b) => a.seq - b.seq,
            );
          });

          setLastUpdatedText(
            new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
          );

          if (isNewSeq && payload.match && !replaying) {
            triggerBallFlash(incomingBall, payload.match);
            playEvent(incomingBall);
          }

          if (
            isNewSeq &&
            !replaying &&
            incomingBall.isWicket &&
            wicketAlertsRef.current
          ) {
            const alertText = `WICKET! ${incomingBall.batterName} out (${incomingBall.totalRunsAfter}/${incomingBall.wicketsAfter})`;
            setWicketToast(alertText);
            if (
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              new Notification("Krikbuzz Live — Wicket!", {
                body: incomingBall.summaryText,
              });
            }
          }
          return;
        }

        if (payload.type === "commentary") {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === payload.seq
                ? { ...b, commentary: payload.commentary }
                : b,
            ),
          );
          return;
        }

        if (
          payload.type === "match_state" ||
          payload.type === "replay_complete"
        ) {
          if (payload.type === "replay_complete") {
            replaying = false;
            void refreshLeaderboard();
          }
          if (payload.match && payload.match.latestSeq >= lastSeqRef.current) {
            const nextMatch = payload.match;
            const prevGameId = currentGameIdRef.current;
            currentGameIdRef.current = nextMatch.currentGameId;
            setMatch(nextMatch);
            if (prevGameId && prevGameId !== nextMatch.currentGameId) {
              setBalls((prev) =>
                prev.filter((b) => b.gameId === nextMatch.currentGameId),
              );
            }
          }
          if (typeof payload.lastSeq === "number") {
            lastSeqRef.current = Math.max(lastSeqRef.current, payload.lastSeq);
          }
          return;
        }

        if (payload.type === "chat_fact_check") {
          applyReceipt(payload);
          return;
        }
        if (payload.type === "chat" && payload.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m._id && m._id === payload.message._id)) {
              return prev;
            }
            return [...prev.slice(-79), payload.message];
          });
          return;
        }

        if (payload.type === "reaction" && payload.counts) {
          setReactions(payload.counts);
          triggerReactionBurst(payload.kind);
          return;
        }

        if (
          payload.type === "poll" &&
          payload.gameId === currentGameIdRef.current
        ) {
          updatePoll(payload);
          return;
        }
        if (payload.type === "leaderboard") {
          void refreshLeaderboard();
        }
      };

      ws.onclose = () => {
        if (cancelled || wsRef.current !== ws) return;
        setWsStatus(navigator.onLine === false ? "offline" : "reconnecting");
        const delayMs =
          navigator.onLine === false
            ? 3000
            : Math.min(5000, 1000 * Math.pow(1.5, attempt));
        attempt += 1;
        clearTimeout(reconnectTimer);
        if (navigator.onLine !== false)
          reconnectTimer = setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    function handleOnline() {
      attempt = 0;
      clearTimeout(reconnectTimer);
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connect();
      } else {
        setWsStatus("connected");
      }
    }

    function handleOffline() {
      setWsStatus("offline");
      clearTimeout(reconnectTimer);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      clearTimeout(flashTimerRef.current);
      clearTimeout(burstTimerRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [refreshLeaderboard, updatePoll, playEvent]);

  function handleAuthSuccess(result) {
    localStorage.setItem(TOKEN_STORAGE_KEY, result.token);
    setUser(result.user);
    setAuthModalMode(null);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
    setChatDraft("");
  }

  function handleChatMessageCreated(savedMessage) {
    setChatMessages((prev) => {
      if (prev.some((m) => m._id && m._id === savedMessage._id)) {
        return prev;
      }
      return [...prev.slice(-79), savedMessage];
    });
  }

  async function handleSendReaction(kind) {
    try {
      const res = await sendReaction(MATCH_ID, kind);
      if (res?.counts) setReactions(res.counts);
    } catch {
      setLoadError(
        "Could not send your reaction. Check the connection and try again.",
      );
    }
  }

  async function toggleWicketAlerts() {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      setWicketToast("");
      return;
    }

    if ("Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {
        // Still allow in-app wicket banner notifications
      }
    }
    setWicketAlertsEnabled(true);
  }

  async function handleAdminAction(action) {
    try {
      await simulateMatchControl(MATCH_ID, action);
    } catch (err) {
      setLoadError(err.message || "Admin action failed");
    }
  }

  useEffect(() => {
    if (!wicketToast) return;
    const timer = setTimeout(() => setWicketToast(""), 6000);
    return () => clearTimeout(timer);
  }, [wicketToast]);

  return {
    match,
    balls,
    user,
    wsStatus,
    lastUpdatedText,
    loadError,
    setLoadError,
    wicketAlertsEnabled,
    wicketToast,
    setWicketToast,
    toggleWicketAlerts,
    authModalMode,
    setAuthModalMode,
    handleAuthSuccess,
    handleLogout,
    handleAdminAction,
    ...fans,
    applyReceipt,
    ...effects,
    chatMessages,
    chatDraft,
    setChatDraft,
    handleChatMessageCreated,
    reactions,
    activeBurst,
    handleSendReaction,
    ballFlash,
  };
}
