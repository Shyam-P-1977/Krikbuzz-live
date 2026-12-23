const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const TOKEN_STORAGE_KEY = "krikbuzz_token";

async function request(path, options = {}) {
  const token = options.token ?? localStorage.getItem(TOKEN_STORAGE_KEY);
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return data;
}

export function buildWebSocketUrl(matchId = "demo", since = null) {
  const explicitWs = (import.meta.env.VITE_WS_URL || "").replace(/\/$/, "");
  let base;
  if (explicitWs) {
    base = explicitWs;
  } else if (API_BASE) {
    base = API_BASE.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  } else {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    base = `${protocol}//${window.location.host}`;
  }

  const params = new URLSearchParams({ matchId });
  if (since !== null && since !== undefined && Number.isInteger(since)) {
    params.set("since", String(since));
  }
  return `${base}/ws?${params.toString()}`;
}

export function getHealth() {
  return request("/api/health", { token: null });
}

export function signupFan({ name, email, password }) {
  return request("/api/auth/signup", {
    method: "POST",
    token: null,
    body: JSON.stringify({ name, email, password }),
  });
}

export function loginUser({ email, password }) {
  return request("/api/auth/login", {
    method: "POST",
    token: null,
    body: JSON.stringify({ email, password }),
  });
}

export function fetchCurrentUser(token) {
  return request("/api/auth/me", { token });
}

export function fetchMatches() {
  return request("/api/matches");
}

export function fetchBallsSince(matchId, since) {
  const query =
    since !== null && since !== undefined
      ? `?since=${encodeURIComponent(since)}`
      : "";
  return request(`/api/matches/${encodeURIComponent(matchId)}/balls${query}`);
}

export function submitPrediction(matchId, { innings, over, bucket, gameId }) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: "POST",
    body: JSON.stringify({ innings, over, bucket, gameId }),
  });
}

export function fetchLeaderboard(matchId) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
}

export function fetchPoll(matchId) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/poll`);
}

export function voteInPoll(matchId, gameId, team) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/poll`, {
    method: "POST",
    body: JSON.stringify({ gameId, team }),
  });
}

export function fetchChatMessages(matchId) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/chat`);
}

export function postChatMessage(matchId, text) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export function askMatch(matchId, question) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export function simulateMatchControl(matchId, action = "step") {
  return request(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

export function fetchReactions(matchId) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/reactions`);
}

export function sendReaction(matchId, kind) {
  return request(`/api/matches/${encodeURIComponent(matchId)}/reactions`, {
    method: "POST",
    token: null,
    body: JSON.stringify({ kind }),
  });
}

export function verifyChatMessage(id, messageId) {
  return request(
    `/api/matches/${encodeURIComponent(id)}/chat/${encodeURIComponent(messageId)}/fact-check`,
    { method: "POST" },
  );
}
