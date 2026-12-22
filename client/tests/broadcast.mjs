import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { createFullServer } from "../../server/src/app.js";
import { matchSimulator } from "../../server/src/services/simulator.js";
import { realtimeBus } from "../../server/src/services/pubsub.js";
import { setAiAdapterForTesting } from "../../server/src/services/ai.js";

const mongoose = createRequire(
  new URL("../../server/package.json", import.meta.url),
)("mongoose");
process.env.JWT_SECRET = "broadcast_test_only";
process.env.REDIS_URL = "";
process.env.GEMINI_API_KEY = "";
setAiAdapterForTesting({ generateCommentary: async (b) => b.summaryText });
await mongoose.connect(
  "mongodb://127.0.0.1:27017/krikbuzz_broadcast_test_" + process.pid,
);
await realtimeBus.init();
const match = await matchSimulator.ensureDemoMatch();
const { httpServer, wsHub } = createFullServer();
await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + httpServer.address().port;
const url = origin + "/#/match/demo";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function request(path, token, body) {
  return fetch(origin + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function fan(name, width, colorScheme) {
  const { token } = await (
    await request("auth/signup", null, {
      name,
      email: name + "@example.test",
      password: "TestOnly123",
    })
  ).json();
  assert.ok(token);
  const page = await browser.newPage({
    viewport: { width, height: 850 },
    colorScheme,
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.addInitScript((t) => {
    localStorage.setItem("krikbuzz_token", t);
    window.haptics = [];
    Object.defineProperty(navigator, "vibrate", {
      value: (value) => window.haptics.push(value),
    });
  }, token);
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector(".conn-connected");
  await page.waitForSelector(".user-pill-name");
  assert.equal(await page.getAttribute("html", "data-theme"), colorScheme);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  return { page, token };
}
async function step(runs, wicket = false) {
  await matchSimulator.stepDelivery("demo", {
    forceWhenPaused: true,
    outcomeOverride: {
      batterRuns: runs,
      isWicket: wicket,
      wicketType: wicket ? "bowled" : "",
      extraType: "none",
      extraRuns: 0,
    },
  });
}
try {
  const first = await fan("Riya", 960, "dark");
  const other = await fan("Amir", 320, "light");
  const page = first.page;
  const theme = page.getByRole("button", { name: "Night Mode" });
  assert.ok((await theme.boundingBox()).height >= 44);
  await theme.click();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".user-pill-name");
  assert.equal(await page.getAttribute("html", "data-theme"), "light");
  assert.equal(
    await page.locator('meta[name="theme-color"]').getAttribute("content"),
    "#006b57",
  );
  assert.equal(
    await page
      .locator(".live-grid")
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
      ),
    2,
  );
  console.log(
    "[PASS] First-visit preferences, persistence, 320px and 960px layout",
  );
  const ballot = { team: "MUM", gameId: match.currentGameId };
  const vote = (token, body = ballot) =>
    request("matches/demo/poll", token, body);
  assert.equal((await vote(null)).status, 401);
  assert.equal(
    (await vote(first.token, { ...ballot, team: "XYZ" })).status,
    400,
  );
  await page.locator(".poll-options button").first().click();
  await other.page.locator(".poll-options").getByText("100%").waitFor();
  assert.equal((await vote(first.token)).status, 409);
  await other.page.locator(".poll-options button").last().click();
  await page.locator(".poll-options").getByText("50%").first().waitFor();
  const state = await (await request("matches/demo/poll", first.token)).json();
  assert.deepEqual(state.counts, { MUM: 1, BLR: 1 });
  assert.equal(state.myVote, "MUM");
  console.log("[PASS] Authenticated, unique votes, two-way WebSocket updates");
  const pick = async (bucket) => {
    await page.getByRole("tab", { name: "Predict", exact: true }).click();
    await page.locator(".bucket-btn").nth(bucket).click();
    await page.waitForSelector(".alert-success");
  };
  await page.bringToFront();
  await pick(2);
  await page.getByRole("tab", { name: "Chat", exact: true }).click();
  await page.fill("#chat-input", "A draft across deliveries");
  await step(6);
  assert.equal(
    await page.locator(".sound-control").getAttribute("aria-pressed"),
    "false",
  );
  assert.deepEqual(await page.evaluate(() => window.haptics), []);
  await page.locator(".sound-control").click();
  await step(6);
  await page.waitForFunction(() => window.haptics.includes(80));
  for (let n = 0; n < 3; n++) await step(6);
  await page.locator(".flash").getByText(/30\+/).waitFor();
  await step(0);
  await page.locator(".reward-pop").getByText("+10 Exact!").waitFor();
  assert.equal(
    await page.inputValue("#chat-input"),
    "A draft across deliveries",
  );
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.locator(".chat-rank").getByText("#1").waitFor();
  await page.locator(".react-fire").click();
  await page.waitForSelector(".reaction-burst-pill");
  console.log(
    "[PASS] Opt-in haptics, milestone, chat draft, rank and off-tab exact reward",
  );
  await pick(0);
  for (let i = 0; i < 6; i++) await step(0);
  await page.waitForFunction(() => document.body.innerText.includes("20 pts"));
  await pick(2);
  for (let i = 0; i < 4; i++) await step(6);
  await page.locator(".flash").getByText(/50\+/).waitFor();
  await step(4);
  await page.locator(".flash.four").waitFor();
  await step(0, true);
  await page.locator(".flash.wicket").waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".achievements .earned").length === 3,
  );
  await pick(1);
  await page.getByRole("tab", { name: "Ask", exact: true }).click();
  for (let i = 0; i < 6; i++) await step(0);
  await page.locator(".reward-pop").getByText("+3 Close!").waitFor();
  await page.locator(".breakdowns button").first().click();
  assert.match(await page.locator(".breakdown").innerText(), /58 runs/);
  await page.getByRole("button", { name: "Overs", exact: true }).click();
  await page.locator(".breakdowns button").last().click();
  assert.match(await page.locator(".breakdown").innerText(), /0 runs/);
  await matchSimulator.control("demo", "new_game");
  await page.getByText("0 votes", { exact: true }).waitFor();
  assert.equal((await vote(first.token)).status, 409);
  assert.deepEqual(errors, []);
  console.log(
    "[PASS] Three badges, boundaries, wicket, close reward, grounded breakdowns and poll reset",
  );
} finally {
  await browser.close();
  await wsHub.close();
  await realtimeBus.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
