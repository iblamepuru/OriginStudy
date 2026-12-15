// Runs against a disposable local demo. It creates synthetic learner records.
const fs = require("node:fs");
const output = fs.mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "originstudy-")) + "/";
console.log("Screenshots", output);
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  // Interrupt connections at the TCP layer so the service worker also loses network access.
  const origin = new URL(process.env.DEMO_URL || "http://127.0.0.1:3000/");
  const net = require("node:net"),
    sockets = new Set();
  let offline = false;
  const proxy = net.createServer((s) => {
    if (offline) return s.destroy();
    sockets.add(s);
    const stream = net.connect(+origin.port, origin.hostname);
    s.on("close", () => {
      sockets.delete(s);
      stream.destroy();
    });
    s.on("error", () => {});
    stream.on("error", () => s.destroy());
    s.pipe(stream);
    stream.pipe(s);
  });
  await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + proxy.address().port + "/";
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + require("node:path").join(__dirname, "tone.wav"),
    ],
  });
  const context = await b.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ["microphone"],
  });
  const p = await context.newPage(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  p.setDefaultTimeout(6500);
  const loc = (s) => p.locator(s),
    wait = (s) => loc(s).first().waitFor(),
    click = (s) => p.getByRole("button", { name: s, exact: true }).first().click(),
    shot = (name) => p.screenshot({ path: output + name + ".png" }),
    answer = (i) => loc(".lab-choices button").nth(i).click();
  try {
    await p.goto(url);
    await wait(".path-row");
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
    await p.waitForTimeout(150);
    await shot("dashfinal");
    await click("Open Pocket Lab");
    await wait(".instrument");
    await shot("lab");
    await click("Use microphone");
    await p.getByText("Captured ≈").waitFor();
    console.log("pitch", await loc(".scope-readings").innerText());
    assert.equal(await loc(".scope-readings strong").innerText(), "330");
    await answer(0);
    await loc("input[type=range]").fill("50");
    await click("Play tone");
    await shot("experiment");
    await click("Try a new example");
    await answer(2);
    await wait(".trial-result");
    await shot("result");
    assert.equal(await loc(".trial-stages strong").count(), 3);
    console.log("results", await loc(".trial-result").innerText());
    await click("Next experiment");
    await answer(0);
    await loc("input[type=range]").fill("1.5");
    await shot("alias");
    await click("Try a new example");
    await answer(0);
    await click("Trace the gap");
    await wait(".trace");
    await click("My twin");
    await wait(".trial-result");
    await shot("history");
    assert.equal(await loc(".trial-result").count(), 2);
    await click("Timeline");
    await p.getByRole("button", { name: /versions/i }).click();
    await p
      .getByText(/Pocket Lab/)
      .first()
      .waitFor();
    await click("Overview");
    for (const width of [320, 360, 390, 768, 853, 1024, 1440]) {
      await p.setViewportSize({ width, height: 880 });
      for (const lang of ["en", "hi", "ta", "te", "kn", "mr", "ml", "bn", "gu"]) {
        await loc('[aria-label="App language"]').selectOption(lang);
        await p.waitForFunction((l) => document.querySelector(".lang select").value === l, lang);
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 1, "Page overflow at " + width + "px in " + lang);
      }
    }
    offline = true;
    for (const s of sockets) s.destroy();
    await p.goto(url);
    await wait("#topic");
    await loc("#options button").first().click();
    await wait("#why:not(:empty)");
    await loc("#lab a").click();
    await wait(".instrument");
    await answer(1);
    await loc("input[type=range]").fill("55");
    await click("Try a new example");
    await answer(2);
    await p.getByText(/Offline practice/).waitFor();
    console.log("offline check passed");
    offline = false;
    const d = await b.newPage({ permissions: [] });
    await d.goto(url + "?practice=lab");
    await d.getByRole("button", { name: "Use microphone" }).click();
    await d.getByText(/Microphone unavailable/).waitFor({ timeout: 5000 });
    console.log("denied microphone check passed");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } catch (e) {
    console.error(e, errors);
    console.log((await loc("body").innerText()).slice(-800));
    await shot("laberror");
    process.exitCode = 1;
  } finally {
    await b.close();
    proxy.close();
  }
})();
