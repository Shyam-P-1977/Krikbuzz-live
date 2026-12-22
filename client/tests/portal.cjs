const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1360, height: 930 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://localhost:5000/", { waitUntil: "networkidle" });
    await p.getByLabel("Next story").click();
    await p.getByLabel("Previous story").click();
    await p.getByLabel("Save story").click();
    await p.locator(".hero-link").click();
    await p.locator("article").waitFor();
    await p.getByRole("link", { name: "Full scorecard and replay" }).click();
    await p.locator(".score-table").first().waitFor();
    await p.getByRole("button", { name: "Replay", exact: true }).click();
    await p.getByRole("button", { name: "Pause" }).click();
    await p.getByRole("button", { name: "Chase" }).click();
    await p.getByRole("button", { name: "Result", exact: true }).click();
    await p.getByRole("button", { name: "Search", exact: true }).click();
    await p.locator("dialog input").fill("Shubman Gill");
    await p.locator(".search-hits a").first().click();
    await p.locator(".player-history").waitFor();
    for (let width of [390, 320, 768, 1024, 1280]) {
      await p.setViewportSize({ width, height: 845 });
      for (let path of [
        "",
        "schedule",
        "match/rajkot",
        "news/saved",
        "scores",
        "rankings",
        "series",
        "teams",
        "match/demo",
        "match/1529237",
      ]) {
        await p.goto("http://localhost:5000/#/" + path);
        await p.waitForTimeout(100);
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          path + " overflow at " + width,
        );
        assert.ok(await p.locator("main").innerText());
      }
    }
    assert.deepEqual(errors, []);
    console.log("PORTAL PASSED");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.log(e);
  process.exitCode = 1;
});
