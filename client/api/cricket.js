import { feed } from "../feed/provider.js";

const ttl = { live: 30, news: 240, fixtures: 600, series: 120, card: 30 };

export default async function handler(req, res) {
  const params = new URL(req.url, "http://localhost").searchParams;
  const view = params.get("view");
  const id = params.get("id");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (
    req.method !== "GET" ||
    !Object.hasOwn(ttl, view) ||
    (["series", "card"].includes(view) && !/^\d{3,9}$/.test(id))
  ) {
    res.statusCode = 400;
    return res.end('{"error":"Invalid feed request"}');
  }
  try {
    const data = await feed(view, Number(id));
    if (!data || data.length === 0) throw new Error("Empty feed");
    const seconds = data.game?.phase === "result" ? 3600 : ttl[view];
    res.setHeader(
      "Cache-Control",
      "public, max-age=10, s-maxage=" + seconds + ", stale-while-revalidate=15",
    );
    res.end(JSON.stringify({ updated: Date.now(), data }));
  } catch {
    res.statusCode = 503;
    res.end('{"error":"Cricket feed temporarily unavailable"}');
  }
}
