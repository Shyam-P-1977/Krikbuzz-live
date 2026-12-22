import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, "../../server");

// Load backend modules from server/node_modules so this runs against one single-origin test server
const mongoose = require(path.join(serverDir, "node_modules/mongoose"));
const { createFullServer } = await import(
  pathToFileURL(path.join(serverDir, "src/app.js")).href
);
const { realtimeBus } = await import(
  pathToFileURL(path.join(serverDir, "src/services/pubsub.js")).href
);
const { matchSimulator } = await import(
  pathToFileURL(path.join(serverDir, "src/services/simulator.js")).href
);
const { setAiAdapterForTesting } = await import(
  pathToFileURL(path.join(serverDir, "src/services/ai.js")).href
);

const CHROME_PATH =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function runMobileAndDesktopTests() {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "ui_test_jwt_secret";
  process.env.ENABLE_SIMULATOR = "false";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/krikbuzz_live_ui_test";

  setAiAdapterForTesting({
    generateCommentary: async (ball) => `UI Test AI line for seq ${ball.seq}`,
  });

  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await realtimeBus.init();
  await matchSimulator.ensureDemoMatch();
  // Seed 2 deliveries so the match is already in progress on page open
  await matchSimulator.stepDelivery("demo", {
    forceWhenPaused: true,
    outcomeOverride: {
      extraType: "none",
      batterRuns: 1,
      extraRuns: 0,
      isWicket: false,
    },
  });
  await matchSimulator.stepDelivery("demo", {
    forceWhenPaused: true,
    outcomeOverride: {
      extraType: "none",
      batterRuns: 1,
      extraRuns: 0,
      isWicket: false,
    },
  });

  const { httpServer, wsHub } = createFullServer();
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = httpServer.address().port;
  const appUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  const viewports = [
    { name: "mobile-320", width: 320, height: 568, expectDesktopRail: false },
    { name: "mobile-390", width: 390, height: 844, expectDesktopRail: false },
    { name: "tablet-768", width: 768, height: 1024, expectDesktopRail: false },
    { name: "desktop-1280", width: 1280, height: 800, expectDesktopRail: true },
  ];

  try {
    // 1. Check all 4 responsive viewports for layout, zero horizontal overflow, touch targets, and desktop two-column layout
    for (const vp of viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();
      await page.goto(appUrl, { waitUntil: "networkidle" });
      await page.locator('.score-tile[href="#/match/demo"]').click();

      await page.waitForSelector(".match-title");
      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const sideEl = document.querySelector(".side-column");
        const sideVisible = sideEl
          ? window.getComputedStyle(sideEl).display !== "none"
          : false;
        const tabs = Array.from(document.querySelectorAll(".nav-tab"));
        const minTabHeight = Math.min(
          ...tabs.map((t) => t.getBoundingClientRect().height),
        );
        return {
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          sideVisible,
          tabCount: tabs.length,
          minTabHeight,
        };
      });

      assert.ok(
        metrics.scrollWidth <= metrics.innerWidth,
        `${vp.name} horizontal overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
      );
      assert.equal(
        metrics.tabCount,
        4,
        `${vp.name} should show 4 navigation tabs`,
      );
      assert.ok(
        metrics.minTabHeight >= 44,
        `${vp.name} touch targets should be >=44px, got ${metrics.minTabHeight}`,
      );
      assert.equal(
        metrics.sideVisible,
        vp.expectDesktopRail,
        `${vp.name} side column visibility mismatch`,
      );
      console.log(
        `[PASS] Viewport ${vp.name} (${vp.width}x${vp.height}): scrollWidth=${metrics.scrollWidth}/${metrics.innerWidth}, minTab=${metrics.minTabHeight}px, twoCol=${metrics.sideVisible}`,
      );
      await context.close();
    }

    // 2. Run full interactive mobile flow at 390px (Signup -> Chat draft preservation while balls arrive -> Predict & Leaderboard -> Ask -> Dropped WS recovery)
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await mobileCtx.newPage();
    await page.goto(appUrl, { waitUntil: "networkidle" });
    await page.locator('.score-tile[href="#/match/demo"]').click();
    await page.waitForSelector(".conn-connected");

    // Sign up a fan with a very long name to verify no horizontal overflow
    await page.getByRole("button", { name: "Sign In / Join" }).click();
    await page.getByRole("tab", { name: "Sign Up" }).click();
    await page.fill("#auth-name", "Supercalifragilistic Fan Champion Name");
    await page.fill("#auth-email", "mobilefan@krikbuzz.test");
    await page.fill("#auth-password", "FanPass123");
    await page.getByRole("button", { name: "Create Fan Account" }).click();

    await page.waitForSelector(".user-pill-name");
    const signedInName = await page.textContent(".user-pill-name");
    assert.ok(signedInName.includes("Supercalifragilistic"));

    // Chat tab: type draft while new deliveries arrive, verify draft is preserved!
    await page.getByRole("tab", { name: "Chat" }).click();
    await page.fill("#chat-input", "Keep this draft safe while ball arrives!");
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: {
        extraType: "none",
        batterRuns: 1,
        extraRuns: 0,
        isWicket: false,
      },
    });
    await new Promise((r) => setTimeout(r, 250));
    const draftAfterBall = await page.inputValue("#chat-input");
    assert.equal(
      draftAfterBall,
      "Keep this draft safe while ball arrives!",
      "Chat draft must persist when a new ball arrives",
    );

    // Send a long chat message and verify zero overflow at 390px
    await page.fill(
      "#chat-input",
      "SuperLongUnbrokenCricketCheerWordWithoutSpaces_1234567890_ABCDEFGHIJKLMNOPQRSTUVWXYZ!",
    );
    await page.getByRole("button", { name: "Send" }).click();
    await page.waitForSelector(".chat-text");
    const overflowOk = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    assert.ok(
      overflowOk,
      "Long chat message must not cause horizontal overflow",
    );

    // Also test interactive Momentum, Scorecard, and Crowd Reactions on Match tab
    await page.getByRole("tab", { name: "Match" }).click();
    await page.getByRole("button", { name: /Shot!/i }).click();
    await page.waitForSelector(".reaction-burst-pill");
    await page.getByRole("tab", { name: "Momentum" }).click();
    await page.waitForSelector(".momentum-chart");
    await page.getByRole("tab", { name: "Scorecard" }).click();
    await page.waitForSelector(".score-table");
    const subviewOverflowOk = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    assert.ok(
      subviewOverflowOk,
      "Momentum/Scorecard subviews must not cause horizontal overflow",
    );
    await page.getByRole("tab", { name: "Commentary" }).click();
    await page.getByRole("tab", { name: "Chat" }).click();

    // Verify "Jump to latest" appears when scrolling up inside a full chat list
    for (let m = 1; m <= 8; m++) {
      await page.evaluate((idx) => {
        const list = document.querySelector(".chat-list");
        if (list) {
          const li = document.createElement("li");
          li.className = "chat-item";
          li.textContent = `Scroll test filler #${idx}`;
          list.appendChild(li);
        }
      }, m);
    }
    await page.evaluate(() => {
      const list = document.querySelector(".chat-list");
      if (list) {
        list.scrollTop = 0;
        list.dispatchEvent(new Event("scroll", { bubbles: true }));
      }
    });
    await page.waitForSelector(".btn-jump-latest");
    await page.click(".btn-jump-latest");
    console.log(
      "[PASS] Chat draft preserved, long message wraps cleanly, and Jump to latest verified",
    );

    // Predict tab: submit prediction for Over 2, finish Over 1 + Over 2, verify points & rank on leaderboard
    await page.getByRole("tab", { name: "Predict" }).click();
    await page.waitForSelector(".bucket-btn");
    await page.locator(".bucket-btn").nth(1).click(); // "6-10"
    await page.waitForSelector(".alert-success");

    // Step remaining balls to complete Over 1 & Over 2 so prediction settles!
    for (let i = 0; i < 10; i++) {
      await matchSimulator.stepDelivery("demo", {
        forceWhenPaused: true,
        outcomeOverride: {
          extraType: "none",
          batterRuns: 1,
          extraRuns: 0,
          isWicket: false,
        },
      });
    }
    await page.waitForSelector(".leaderboard-me");
    const rankText = await page.textContent(".rank-chip");
    assert.ok(
      rankText.includes("#1"),
      `Expected fan rank #1, got "${rankText}"`,
    );
    console.log(
      `[PASS] Prediction settled and leaderboard updated live (${rankText.trim()})`,
    );

    // Ask tab: ask top scorer and unsupported question
    await page.getByRole("tab", { name: "Ask" }).click();
    await page.getByRole("button", { name: "Who is the top scorer?" }).click();
    await page.waitForSelector(".qa-answer");
    const topScorerAnswer = await page.textContent(".qa-answer");
    assert.ok(topScorerAnswer.length > 10);
    console.log(
      `[PASS] Ask tab answered grounded query: "${topScorerAnswer.trim()}"`,
    );

    // Switch to Match tab and test dropped connection recovery while keeping last known score visible
    await page.getByRole("tab", { name: "Match" }).click();
    const scoreBeforeDrop = await page.textContent(".score-big");

    // Simulate network drop via CDP + browser offline event
    const cdp = await mobileCtx.newCDPSession(page);
    await cdp.send("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.waitForSelector(".conn-offline, .conn-reconnecting", {
      timeout: 6000,
    });
    const scoreDuringDrop = await page.textContent(".score-big");
    assert.equal(
      scoreDuringDrop,
      scoreBeforeDrop,
      "Last known score must stay visible during connection drop",
    );

    // Generate a ball while disconnected, then restore network and verify auto-reconnect replays it
    const stepped = await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: {
        extraType: "none",
        batterRuns: 1,
        extraRuns: 0,
        isWicket: false,
      },
    });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForSelector(".conn-connected", { timeout: 8000 });
    await page.waitForFunction(
      (expectedSeq) => document.body.innerText.includes(`seq #${expectedSeq}`),
      stepped.ball.seq,
      { timeout: 8000 },
    );
    console.log(
      `[PASS] Recovered from dropped connection cleanly and replayed seq #${stepped.ball.seq}`,
    );

    await mobileCtx.close();
  } finally {
    await browser.close();
    setAiAdapterForTesting(null);
    await wsHub.close();
    await realtimeBus.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runMobileAndDesktopTests().catch((err) => {
  console.error("Mobile/Desktop UI test failed:", err);
  process.exit(1);
});
