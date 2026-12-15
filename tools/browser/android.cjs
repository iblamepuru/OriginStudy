// Integration check for the APK's packaged assets. Android and hardware are simulated.
// Run only against a disposable server. The directory in SHOTS receives the judge captures.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
(async () => {
  const apk =
    process.env.APK || path.join(__dirname, "../../android/app/build/outputs/apk/debug/app-debug.apk");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bundled-"));
  const images = process.env.SHOTS || root;
  fs.mkdirSync(images, { recursive: true });
  execFileSync("python3", [
    "-c",
    "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);z.extractall(sys.argv[2],[p for p in z.namelist() if p.startswith('assets/web/')])",
    apk,
    root,
  ]);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1.5,
    isMobile: true,
    hasTouch: true,
  });
  const base = "https://appassets.androidplatform.net",
    server = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const keys = [],
    errors = [];
  let offline = true;
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 200));
  });
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    window.pending = {};
    const dispatch = (name, detail) =>
      window.dispatchEvent(new CustomEvent("originnative:" + name, { detail }));
    window.OriginNative = {
      serverUrl: () => localStorage.server || "http://10.0.2.2:3000",
      setServerUrl: (url) => {
        localStorage.server = url;
        return true;
      },
      stage: (url, method, binary, body) => {
        const token = crypto.randomUUID();
        pending[token] = { url, method, binary, body };
        return token;
      },
      discard: (key) => delete pending[key],
      speak: (text, lang) => {
        window.spoken = { text, lang };
        return true;
      },
      stopSpeaking() {},
      startListening: (lang) => {
        dispatch("speech", { kind: "partial", text: "I used" });
        setTimeout(() => {
          dispatch("speech", {
            kind: "final",
            text: "A list is mutable, so I can append new items. A tuple is immutable. I use a tuple to store a fixed pair of coordinates.",
          });
          dispatch("speech", { kind: "end" });
        }, 100);
      },
      cancelListening() {},
      stopListening() {},
      remindersEnabled: () => !!window.events,
      schedule: (id, raw, on) => {
        window.events = on ? JSON.parse(raw) : null;
        dispatch("reminders", { id, on, ok: true });
      },
      shareCalendar: (text) => (window.calendar = text),
      printPage() {},
    };
    function store(raw) {
      sessionStorage.timer = raw;
      return true;
    }
    window.FocusDevice = {
      read: () => sessionStorage.timer || "{}",
      startSession: store,
      store,
      stopSession: () => delete sessionStorage.timer,
      now: () => Date.now(),
      connected: () => !!window.consent,
      hits: () => 0,
      apps: () =>
        JSON.stringify(
          ["Calculator", "Notes", "Social", "Videos"].map((name) => ({ name, id: "example." + name })),
        ),
      openAccessibilitySettings: () => (window.consent = true),
    };
  });
  await page.route(base + "/**", async (route) => {
    const u = new URL(route.request().url()),
      p = u.pathname;
    if (p.startsWith("/_local/")) {
      const r = await page.evaluate((key) => pending[key], p.split("/").pop());
      if (offline) return route.fulfill({ status: 503, headers: { "X-Origin-Offline": "true" }, body: "{}" });
      const target = new URL(r.url);
      const res = await page.request.fetch(new URL(target.pathname + target.search, server).href, {
        method: r.method,
        headers: {
          "Content-Type": r.binary ? "application/octet-stream" : "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        data: r.body ? (r.binary ? Buffer.from(r.body, "base64") : r.body) : undefined,
      });
      if (r.method === "POST" && target.pathname === "/api/learners") keys.push((await res.json()).id);
      return route.fulfill({ response: res });
    }
    const file = path.join(root, "assets/web", p === "/" ? "index.html" : p);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    const policy =
      "default-src 'self'; script-src 'self' " +
      (p === "/revision.html" ? "'unsafe-inline'" : "'wasm-unsafe-eval'") +
      "; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: blob: data:; media-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    return route.fulfill({
      path: file,
      headers: { "Content-Security-Policy": policy, "X-Content-Type-Options": "nosniff" },
    });
  });
  const click = (n) =>
    page
      .getByRole("button", { name: n, exact: typeof n === "string" })
      .first()
      .click();
  const see = (t) => page.getByText(t).first().waitFor();
  const shot = async (name, top = true) => {
    if (top) await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(230);
    await page.screenshot({ path: path.join(images, name + ".png") });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 1),
      name + " overflow",
    );
    console.log(name);
  };
  const back = () => page.evaluate(() => window.originBack());
  const go = async (name) => {
    await page.goto(base + "/?open=" + name);
    await page.locator(".top .user").waitFor();
  };
  const profile = async (role, action) => {
    await click("Switch profile");
    await click("New profile");
    await click(role);
    await click(action);
  };
  try {
    await page.goto(base);
    await see("Can’t reach server");
    await shot("offline");
    await page.getByText("Revision pack").click();
    await page.waitForSelector("#topic");
    await shot("revision");
    await page.goBack();
    await click("Change server");
    await click("USB phone");
    offline = false;
    await click("Test connection");
    await see("Save & connect");
    await shot("server");
    await click("Save & connect");
    await page.waitForSelector(".path-row");
    await page.locator(".welcome h1").filter({ hasText: "Ravi" }).waitFor();
    await shot("overview");
    assert.equal(
      await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)),
      0,
    );
    for (const width of [320, 360, 390, 412, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width + 1),
        "dashboard width " + width,
      );
    }
    await click("More");
    await click("Server");
    await see("Test connection");
    assert(await back());
    await click("Overview");
    await click("Focus mode");
    await click("Study only");
    await click(/Choose study apps/);
    await page.getByLabel(/Notes/).check();
    await page.getByLabel(/Calculator/).check();
    await shot("picker");
    await click(/Done · 2 blocked/);
    await click("Set up Accessibility");
    await click(/I agree/);
    await see("2 apps selected for blocking");
    await shot("focus");
    await click("Start timer");
    await page.waitForTimeout(1200);
    await click("Pause");
    await click("Finish & save");
    await see("Session saved");
    assert(await back());
    await page.waitForSelector(".path-row");
    await click("Snap & Learn");
    await page.waitForSelector("main select option", { state: "attached" });
    await page.getByLabel("Choose image").setInputFiles(path.join(__dirname, "../../docs/snap-test.png"));
    await click("Read text");
    await page.waitForFunction(() => document.querySelector("main textarea").value.length > 0, null, {
      timeout: 18000,
    });
    await click("Check my working");
    await see("Step 3");
    await shot("ocr", false);
    await back();
    await click("Lecture notes");
    await page
      .locator("main textarea")
      .fill(
        "Sampling means measuring a signal at regular intervals. The Nyquist rate is twice the highest frequency. Aliasing makes high frequencies look like low frequencies.",
      );
    await click("Make revision notes");
    await see("flashcards in your review deck");
    await shot("lecture", false);
    await back();
    await click("Flashcards");
    await page.locator(".flashcard").first().click();
    await shot("flashcards");
    await back();
    await click("Open Pocket Lab");
    await page.waitForSelector(".instrument");
    await page.locator(".lab-choices button").first().click();
    await shot("pocket");
    assert(await back());
    await click("My twin");
    await page.waitForSelector("main .card");
    await shot("twin");
    await click("Overview");
    await click("What-if simulator");
    await page.waitForSelector(".compare");
    await shot("whatif");
    await back();
    await click("Exam mentor");
    await page.waitForSelector(".banner");
    await shot("mentor");
    await click("Overview");
    await click(/Study library/);
    await page.waitForSelector(".subject-card");
    await shot("library");
    await click("Science & maths");
    await page.getByLabel("Search library").fill("photosynthesis");
    await click("Photosynthesis");
    await page.waitForSelector(".library-read");
    await shot("lesson");
    await click("Overview");
    await click("AI viva");
    await click(/Listen/);
    assert(await page.evaluate(() => !!window.spoken.text));
    await shot("viva");
    await click("Dictate");
    await page.waitForFunction(() => document.querySelector("main textarea").value.includes("tuple"));
    await click("Overview");
    await click("Open assistant chat");
    await click("Explain photosynthesis in simple terms.");
    await page.waitForSelector("article.os-reply");
    await shot("assistant");
    assert(await back());
    await go("studio");
    await page
      .getByLabel("Upload notes")
      .setInputFiles(path.join(__dirname, "../../docs/samples/biology.txt"));
    await see(/Check the text before/);
    await page.getByLabel("Topic", { exact: true }).fill("Biology");
    await click("Summarise and save");
    await see("Short notes");
    await shot("notes");
    await click("50 marks");
    await click("Start practice test");
    await page.getByLabel("Answer 1", { exact: true }).waitFor();
    await shot("paper");
    await go("schedule");
    await page
      .getByLabel("Upload planner")
      .setInputFiles(path.join(__dirname, "../../docs/samples/planner.csv"));
    await see(/Check the text before/);
    await click("Preview schedule");
    await click("Save schedule");
    await page.waitForSelector(".st-count");
    await shot("planner");
    await page.locator(".studio summary").first().click();
    await click("Enable phone reminders");
    await see("Android reminders enabled");
    await click("Share or add to calendar");
    assert(await page.evaluate(() => calendar.includes("BEGIN:VALARM") && events.length > 0));
    await profile("Teacher", "Start teaching");
    await page.waitForSelector(".advisor-banner");
    const room = await (
      await page.request.post(new URL("api/learners/" + keys[1] + "/classes", server).href, {
        data: { name: "ECE 3A", subject: "Signals" },
      })
    ).json();
    await page.request.post(new URL("api/learners/" + keys[0] + "/classes/join", server).href, {
      data: { code: room.join_code },
    });
    await page.goto(base);
    await page.waitForSelector(".class-card");
    await shot("teacher");
    await page.locator(".class-card").first().click();
    await click(/Take attendance/);
    await click("Start attendance");
    await page.waitForSelector("canvas.qr");
    await shot("attendance");
    await click("Stop");
    await back();
    await click(/Dashboard/);
    await page.locator(".trow .text-link").first().click();
    await page.waitForSelector(".report");
    await shot("guardian");
    await back();
    await back();
    await click(/Insights/);
    await page.waitForSelector(".cause-chain");
    await shot("insights");
    await page.getByRole("tab", { name: "Check-ins" }).click();
    await page.waitForSelector(".warn-row");
    await shot("checkins");
    await click("Teach It");
    await click("Make card");
    await page.waitForSelector(".teach-card");
    await shot("teach");
    await click("Pocket");
    await click("Open room");
    await see("Room code");
    await shot("room");
    await click("Close room");
    await click("Grading");
    await page.locator('input[placeholder="Student name"]').fill("Maya");
    await page.locator("main textarea").fill("Sampling at twice the highest frequency avoids aliasing.");
    await click("Grade");
    await click("Approve");
    await see("Final:");
    await shot("grading", false);
    await profile("Interview", "Start interview prep");
    await see("Use this job");
    await shot("interview");
    await click("STAR stories");
    await page.waitForSelector(".star-grid");
    await page.getByPlaceholder("e.g. Fixing the robot before the demo").fill("Repairing the dashboard");
    for (const [i, text] of [
      "Our reporting dashboard stopped updating a day before a demo.",
      "I had to recover a week of missing sales data.",
      "I traced an import error and wrote a script that flagged invalid rows.",
      "I restored 7 days of records and the team met the deadline.",
    ].entries())
      await page.locator(".star-grid textarea").nth(i).fill(text);
    await shot("stories");
    await click("Add story");
    await see(/ s spoken/);
    await back();
    await click("HR round");
    await page.locator(".class-card").first().click();
    await see("A good answer");
    await shot("hr");
    await back();
    await click("Readiness");
    await see("Practice readiness");
    await shot("readiness");
    await back();
    await click("Résumé vs job");
    await page
      .getByLabel("Résumé text")
      .fill("Built a Python dashboard for 20 teams. Reduced data entry time by 25%. SQL and Excel.");
    await click("Compare with the job");
    await page.locator(".coverage-ring,textarea[aria-label='Job description']").first().waitFor();
    if (await page.getByLabel("Job description").count()) {
      await page
        .getByLabel("Job description")
        .fill("A data analyst with Python, SQL, statistics and machine learning skills.");
      await click("Compare with the job");
    }
    await page.waitForSelector(".coverage-ring");
    await page.locator(".coverage-ring").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("resume", false);
    await back();
    await click("Set role & rate skills");
    await page.getByLabel("Job role").fill("Data Analyst");
    await page
      .getByLabel(/Interview date and time/)
      .fill(new Date(Date.now() + 864000000).toISOString().slice(0, 10) + "T16:30");
    await click("Suggest skills for this role");
    await page.locator(".st-options").first().locator("button").first().click();
    await page.locator(".st-options").last().locator("button").last().click();
    await click("Save placement plan");
    await see("Daily plan");
    await shot("skills");
    await back();
    await click("HR & technical interview");
    await click("Technical");
    await click("Start interview");
    await click("Dictate answer");
    await page.waitForFunction(() => document.querySelector("main textarea").value.includes("tuple"));
    await shot("technical");
    await click("Switch profile");
    await shot("profiles");
    await page.getByText("Ravi Kumar · demo").click();
    await page.waitForSelector(".path-row");
    assert.deepEqual(errors, []);
    console.log("PASS: packaged UI against FastAPI, simulated Android bridge");
  } catch (e) {
    console.log((await page.locator("body").innerText()).slice(0, 950));
    throw e;
  } finally {
    for (const id of keys) await page.request.delete(new URL("api/learners/" + id, server).href);
    await browser.close();
    if (process.env.SHOTS) fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
