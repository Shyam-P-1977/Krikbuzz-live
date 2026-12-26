import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { catalogue, headlines } from "./data/cricket.js";

export const Cricket = createContext(null);
export const useCricket = () => useContext(Cricket);
const prefix = "krikbuzz_feed_v1_";

function load(key) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key));
  } catch {
    return null;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {}
}

function useFeed(key, seconds, refresh) {
  const [state, set] = useState(() => ({ key, response: key && load(key) }));
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let busy = false;
    async function poll() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/api/cricket?view=" + key, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(12000),
          ]),
        });
        if (!res.ok) throw Error();
        const response = await res.json();
        if (!response.updated || !response.data || controller.signal.aborted)
          return;
        if (!key.includes("&")) save(key, response);
        set({ key, response });
      } catch {
        if (!controller.signal.aborted)
          set((old) => ({
            key,
            response: old.key === key && old.response,
            error: true,
          }));
      } finally {
        busy = false;
      }
    }
    poll();
    const timer = setInterval(poll, seconds * 1000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
    };
  }, [key, seconds, refresh]);
  return state.key === key && key ? state : {};
}

export function useCoverage([page, id], saved) {
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const scores = useFeed("live", 45, version);
  const fixtures = useFeed("fixtures", 600, version);
  const news = useFeed("news", 300, version);
  const base = useMemo(
    () => catalogue([fixtures.response, scores.response]),
    [fixtures, scores],
  );
  const current = page === "match" ? base.byId[id] : null;
  const matchId =
    page === "match" &&
    !current?.card &&
    !current?.innings &&
    (current?.matchId || id?.match(/^cb-(\d+)$/)?.[1]);
  const detail = useFeed(
    matchId && current?.phase !== "upcoming" ? "card&id=" + matchId : null,
    current?.phase === "result" ? 3600 : 45,
    version,
  );
  const card = detail.response?.data;
  const tour =
    page === "series"
      ? base.games.find((g) => g.series === id && g.seriesId)?.seriesId
      : current?.seriesId || card?.game?.seriesId;
  const series = useFeed(tour ? "series&id=" + tour : null, 150, version);
  const data = useMemo(() => {
    if (!series.response && !card?.game) return base;
    const extra = card?.game &&
      (!current ||
        current.phase === "pending" ||
        card.game.phase === "result") && {
        updated: detail.response.updated,
        data: [card.game],
      };
    return catalogue([
      fixtures.response,
      scores.response,
      series.response,
      extra,
    ]);
  }, [
    base,
    series.response,
    card,
    current,
    detail.response,
    fixtures.response,
    scores.response,
  ]);
  const stories = useMemo(
    () => headlines(news.response?.data || [], load("bookmarks") || []),
    [news.response, saved],
  );
  useEffect(() => {
    save(
      "bookmarks",
      stories.filter((s) => s.publisher && saved.includes(s.id)),
    );
  }, [stories, saved]);
  return {
    ...data,
    stories,
    refresh,
    card,
    cardError: detail.error,
    scores,
    news,
    fixtures,
  };
}
