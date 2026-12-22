import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildWebSocketUrl,
  fetchChatMessages,
  fetchCurrentUser,
  fetchLeaderboard,
  fetchMatches,
  fetchReactions,
  sendReaction,
  simulateMatchControl,
  TOKEN_STORAGE_KEY,
} from "./api.js";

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

  const [leaderboardData, setLeaderboardData] = useState({
    leaderboard: [],
    currentUserRank: null,
    currentUserEntry: null,
    myPredictions: [],
  });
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

  const refreshLeaderboard = useCallback(async () => {
    try {
      const data = await fetchLeaderboard(MATCH_ID);
      setLeaderboardData(data);
    } catch {
      // Keep last known leaderboard on transient error
    }
  }, []);

  function triggerBallFlash(ball) {
    let type = null;
    let label = "";
    if (ball.isWicket) {
      type = "wicket";
      label = `WICKET! ${ball.batterName} out`;
    } else if (ball.batterRuns === 6) {
      type = "six";
      label = `MAXIMUM SIX! +${ball.runs}`;
    } else if (ball.batterRuns === 4) {
      type = "four";
      label = `CRACKING FOUR! +${ball.runs}`;
    }
    if (!type) return;

    clearTimeout(flashTimerRef.current);
    setBallFlash({ type, label, seq: ball.seq });
    flashTimerRef.current = setTimeout(() => setBallFlash(null), 2600);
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
        const [matchesRes, lbRes, chatRes, reactRes] = await Promise.all([
          fetchMatches(),
          fetchLeaderboard(MATCH_ID),
          fetchChatMessages(MATCH_ID),
          fetchReactions(MATCH_ID).catch(() => ({ counts: DEFAULT_REACTIONS })),
        ]);

        if (ignore) return;
        const demoMatch =
          matchesRes.matches?.find((m) => m.matchId === MATCH_ID) ||
          matchesRes.matches?.[0];
        if (demoMatch && !hasConnectedOnceRef.current) {
          setMatch(demoMatch);
          currentGameIdRef.current = demoMatch.currentGameId;
          if (demoMatch.latestSeq > lastSeqRef.current) {
            lastSeqRef.current = demoMatch.latestSeq;
          }
        }
        setLeaderboardData(lbRes);
        setChatMessages(chatRes.messages || []);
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

  // Live WebSocket stream with automatic reconnect & since=<lastSeq> replay
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer = null;
    let attempt = 0;

    function connect() {
      if (cancelled) return;
      const since = hasConnectedOnceRef.current ? lastSeqRef.current : null;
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

          if (isNewSeq) {
            triggerBallFlash(incomingBall);
          }

          if (isNewSeq && incomingBall.isWicket && wicketAlertsRef.current) {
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

        if (payload.type === "leaderboard") {
          void refreshLeaderboard();
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsStatus(navigator.onLine === false ? "offline" : "reconnecting");
        const delayMs =
          navigator.onLine === false
            ? 3000
            : Math.min(5000, 1000 * Math.pow(1.5, attempt));
        attempt += 1;
        clearTimeout(reconnectTimer);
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
  }, [refreshLeaderboard]);

  function handleAuthSuccess(result) {
    localStorage.setItem(TOKEN_STORAGE_KEY, result.token);
    setUser(result.user);
    setAuthModalMode(null);
    void refreshLeaderboard();
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
    setChatDraft("");
    void refreshLeaderboard();
  }

  function handlePredictionSaved(newPrediction) {
    setLeaderboardData((prev) => ({
      ...prev,
      myPredictions: [...(prev.myPredictions || []), newPrediction],
    }));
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
    if (!match?.currentGameId) return;
    setLeaderboardData((prev) => ({ ...prev, myPredictions: [] }));
    void refreshLeaderboard();
  }, [match?.currentGameId, refreshLeaderboard]);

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
    leaderboardData,
    handlePredictionSaved,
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
