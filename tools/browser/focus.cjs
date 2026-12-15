const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
(async () => {
  const baseURL = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const req = await request.newContext({ baseURL });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const out = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "focus-"));
  console.log(out);
  const profiles = [],
    errors = [];
  async function mobile() {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    p.setDefaultTimeout(5500);
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("console", (e) => {
      if (e.type() === "error") console.log(e.text());
    });
    return p;
  }
  const click = (p, name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  async function shot(p, name) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: out + "/" + name + ".png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  try {
    // Run the actual APK's local page with a fake OS boundary. Real Android checks are in docs/FOCUS.md.
    const apk = path.resolve(__dirname, "../../frontend/public/OriginStudy-Focus.apk");
    const html = execFileSync("python3", [
      "-c",
      "import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read('assets/index.html'))",
      apk,
    ]);
    assert.deepEqual(await (await req.get("OriginStudy-Focus.apk")).body(), fs.readFileSync(apk));
    const a = await mobile();
    await a.addInitScript(() => {
      window.t = 100000;
      window.FocusDevice = {
        now: () => t,
        read: () => sessionStorage.focus || "{}",
        store: (raw) => {
          sessionStorage.focus = raw;
          return true;
        },
        apps: () =>
          JSON.stringify(
            ["Calculator", "Social", "Notes", "Music"].map((name) => ({ id: "example." + name, name })),
          ),
        connected: () => !!window.ready,
        settings: () => {
          window.ready = true;
        },
        hits: () => 3,
        copy: (code) => {
          window.copied = code;
        },
      };
    });
    await a.route("https://originstudy.invalid/", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    await a.goto("https://originstudy.invalid/");
    await click(a, "Switch to interview");
    await click(a, "Study only");
    await click(a, /Choose study apps/);
    await a.getByLabel(/Notes/).check();
    await click(a, /Done · 3 blocked/);
    assert(await a.getByRole("button", { name: "Start timer" }).isDisabled());
    await click(a, "Set up Accessibility");
    await click(a, /I agree/);
    await a.getByText("3 apps selected for blocking").waitFor();
    await shot(a, "native");
    await click(a, "Start timer");
    await a.evaluate(() => (window.t += 3650000));
    await click(a, "Pause");
    assert.equal(await a.getByRole("timer").textContent(), "00:59:10");
    await click(a, "Resume");
    await a.evaluate(() => (window.t += 3600000));
    await a.getByText("Complete", { exact: true }).waitFor();
    await click(a, "Finish & save");
    await click(a, "Copy last session code");
    const receipt = await a.evaluate(() => window.copied);
    assert.match(receipt, /^OS1-interview-.*-7200-3$/);
    await click(a, "New session");
    await click(a, "Block list");
    await click(a, /Choose distractions/);
    await a.getByLabel("Search apps").fill("soc");
    await a.getByLabel(/Social/).check();
    await click(a, /Done · 1 blocked/);
    await a.close();
    for (const role of ["student", "interview", "teacher"]) {
      const r = await req.post("api/learners", { data: { name: "Test " + role, role, language: "en" } });
      assert.ok(r.ok(), await r.text());
      const l = await r.json();
      profiles.push(l.id);
      const p = await mobile();
      await p.addInitScript((l) => {
        localStorage.setItem("originstudy.learner", l.id);
        localStorage.setItem("originstudy.profiles", JSON.stringify([{ ...l, demo: false }]));
      }, l);
      await p.goto(baseURL + (role === "teacher" ? "?open=focus" : ""));
      if (role === "teacher") {
        await p.waitForTimeout(1000);
        assert.equal(await p.locator(".fo").count(), 0);
        await p.close();
        continue;
      }
      await click(p, "Focus mode");
      await click(p, "3h");
      assert.equal(await p.getByRole("timer").textContent(), "03:00:00");
      assert(
        (await p.getByText("Open Android app").getAttribute("href")).includes(
          "role=" + role + "&minutes=180",
        ),
      );
      await shot(p, role);
      if (role === "interview") {
        await p.getByText("Import a phone session").click();
        await p.getByLabel("Session code").fill(receipt);
        await click(p, "Import session");
        await p.getByText(/120 full minutes/).waitFor();
        await click(p, "New session");
        await click(p, "Stopwatch");
        await click(p, "Start stopwatch");
      } else {
        await click(p, "Custom");
        await p.getByRole("spinbutton").fill("721");
        assert(await p.getByRole("button", { name: "Start timer" }).isDisabled());
        await p.getByRole("spinbutton").fill("240");
        await click(p, "Start timer");
        await click(p, "Add 15 min");
        assert.match(await p.getByRole("timer").textContent(), /^04:1[45]/);
      }
      await p.waitForTimeout(1300);
      await click(p, "Pause");
      await p.goto(baseURL + "?open=focus");
      await click(p, "Resume");
      await click(p, "Pause");
      await click(p, "Finish & save");
      await p.getByText("Session saved").waitFor();
      await click(p, "Back to overview");
      await p.close();
    }
    assert.deepEqual(errors, []);
    console.log("Mobile focus flows and local APK UI passed");
  } finally {
    for (const id of profiles) await req.delete("api/learners/" + id);
    await req.dispose();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
