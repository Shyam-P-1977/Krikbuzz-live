import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchLeaderboard,
  fetchPoll,
  voteInPoll,
  TOKEN_STORAGE_KEY,
} from "./api.js";

const empty = {
  leaderboard: [],
  myPredictions: [],
  currentUserRank: null,
  currentUserEntry: null,
};
export default function useFans(user, gameId, connection) {
  const [data, setData] = useState(empty);
  const [poll, setPoll] = useState(null);
  const [reward, setReward] = useState(null);
  const requestId = useRef(0);
  const lastCall = useRef(undefined);
  const voter = user?.id;
  const scope = useRef(0);
  const refreshLeaderboard = useCallback(async () => {
    const id = ++requestId.current;
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    try {
      const next = await fetchLeaderboard("demo");
      if (
        id !== requestId.current ||
        token !== localStorage.getItem(TOKEN_STORAGE_KEY)
      )
        return;
      const call = next.fanStats?.lastCall;
      // Establish a baseline on login. Replays and other fans' results cannot
      // re-trigger an already seen settlement, including after reconnection.
      if (
        call &&
        lastCall.current !== undefined &&
        lastCall.current !== call._id
      )
        setReward(call);
      lastCall.current = call?._id ?? null;
      setData(next);
    } catch {
      /* Keep the last standings during a connection interruption. */
    }
  }, []);
  useEffect(() => {
    lastCall.current = undefined;
    setReward(null);
    setData(empty);
    setPoll(null);
    requestId.current++;
  }, [voter]);
  const updatePoll = useCallback((next) => {
    setPoll((prev) => {
      if (prev?.gameId !== next.gameId) return next;
      // Votes are immutable. Late GET/POST responses may contain older totals.
      const fresh = prev.total > next.total ? prev : next;
      return { ...fresh, myVote: next.myVote || prev.myVote || null };
    });
  }, []);
  useEffect(() => {
    scope.current++;
    if (!gameId || connection === "offline") return;
    let active = true;
    void refreshLeaderboard();
    fetchPoll("demo")
      .then((next) => {
        if (active && next.gameId === gameId) updatePoll(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [voter, gameId, connection, refreshLeaderboard, updatePoll]);
  useEffect(() => {
    if (!reward) return;
    const id = setTimeout(() => setReward(null), 4100);
    return () => clearTimeout(id);
  }, [reward]);

  async function vote(team) {
    const start = scope.current;
    try {
      const next = await voteInPoll("demo", gameId, team);
      if (start === scope.current && next.gameId === gameId) updatePoll(next);
    } catch (err) {
      if (err.status === 409) {
        const next = await fetchPoll("demo");
        if (start === scope.current && next.gameId === gameId) updatePoll(next);
      }
      throw err;
    }
  }
  function saved(p) {
    if (p.gameId !== gameId || p.userId !== voter) return;
    setData((prev) =>
      prev.myPredictions.some((item) => item._id === p._id)
        ? prev
        : { ...prev, myPredictions: [...prev.myPredictions, p] },
    );
  }
  return {
    leaderboardData: data,
    refreshLeaderboard,
    handlePredictionSaved: saved,
    poll: poll?.gameId === gameId ? poll : null,
    updatePoll,
    vote,
    reward,
  };
}
