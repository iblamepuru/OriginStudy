const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const req = await request.newContext({ baseURL: url });
  const out = require("node:fs").mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "roles-"),
  );
  console.log(out);
  const profiles = [],
    errors = [];
  let current;
  async function post(path, data) {
    const r = await req.post("/api/learners" + path, { data });
    assert.ok(r.ok(), await r.text());
    return r.json();
  }
  async function create(role) {
    const l = await post("", { name: "Demo " + role, role, language: "en" });
    profiles.push(l.id);
    return l;
  }
  async function visit(l) {
    const p = (current = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    }));
    p.setDefaultTimeout(7500);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url() + " " + r.status());
    });
    await p.addInitScript((l) => {
      localStorage.setItem("originstudy.learner", l.id);
      localStorage.setItem("originstudy.profiles", JSON.stringify([{ ...l, demo: false }]));
    }, l);
    await p.goto(url);
    return p;
  }
  const click = (p, n) =>
    p
      .getByRole("button", { name: n, exact: typeof n === "string" })
      .first()
      .click();
  async function shot(p, name) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(250);
    await p.screenshot({ path: out + "/" + name + ".png" });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  try {
    const teacher = await create("teacher"),
      student = await create("student");
    const room = await post("/" + teacher.id + "/classes", { name: "Biology lab", subject: "Biology" });
    await post("/" + student.id + "/classes/join", { code: room.join_code });
    const t = await visit(teacher);
    await click(t, /Exit tickets/);
    const key = t.locator(".paper-question summary").first();
    await key.click();
    await t.emulateMedia({ media: "print" });
    assert.ok(await t.locator(".worksheet").isVisible());
    assert.ok(await key.isHidden());
    await t.pdf({ path: out + "/worksheet.pdf", format: "A4" });
    await t.emulateMedia({ media: "screen" });
    await key.click();
    await shot(t, "teacher");
    await click(t, "Open for class");
    await t.getByText("Close ticket").waitFor();
    const s = await visit(student);
    await click(s, "More");
    await click(s, /My classes and attendance/);
    await s.locator(".class-card").first().click();
    await click(s, /Exit tickets/);
    await click(s, "Haemoglobin");
    await click(s, "Confident");
    await click(s, "Water");
    await s.locator(".check-q").last().getByText("Unsure").click();
    await shot(s, "student");
    await click(s, "Submit ticket");
    await s
      .getByText(/Submitted/)
      .first()
      .waitFor();
    await click(s, /Open daily recall/i);
    await s.getByText(/You felt confident but missed a class question/).waitFor();
    await s.locator(".recall-options button").first().click();
    assert.ok(await s.getByRole("button", { name: "Check answer" }).isDisabled());
    await click(s, "Confident");
    await shot(s, "recall");
    for (const w of [320, 360, 768, 1440, 390]) {
      await s.setViewportSize({ width: w, height: 844 });
      assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await click(s, "Check answer");
    await s.locator(".recall-miss").waitFor();
    await click(s, "Explain my mistake");
    const note = s.locator(".recall-coach small");
    await note.waitFor({ timeout: 65000 });
    console.log("Recall coach", await note.innerText());
    if (process.env.REQUIRE_GEMMA) assert.match(await note.innerText(), /gemma/i);
    await shot(s, "feedback");
    await click(s, "Next question");
    await s.goto(url + "?open=recall");
    await s.getByText("Question 2 of 3").waitFor();
    for (const index of [1, 2]) {
      await s.locator(".recall-options button").nth(index).click();
      await click(s, index === 1 ? "Unsure" : "Confident");
      await click(s, "Check answer");
      await s.locator(".recall-feedback").waitFor();
      await click(s, index === 1 ? "Next question" : "See daily results");
    }
    await s.getByText("Today’s answers").waitFor();
    assert.equal(await s.locator(".recall-list button").count(), 3);
    await shot(s, "summary");
    const event = s.waitForEvent("download");
    await click(s, "Download calendar file");
    await (await event).saveAs(out + "/recall.ics");
    const ics = require("node:fs").readFileSync(out + "/recall.ics", "utf8");
    assert.match(ics, /DTSTART;VALUE=DATE:\d{8}\r\n/);
    assert.ok(!ics.includes(student.id) && !ics.includes(student.name));
    await s.locator(".recall-list button").first().click();
    await s.locator(".recall-miss").waitFor();
    await click(s, "See daily results");
    await click(s, "Back to overview");
    await s.getByText("See today’s results").waitFor();
    await shot(s, "home");
    await s.setViewportSize({ width: 1440, height: 1140 });
    await shot(s, "desktop");
    await click(s, "My twin");
    await s.getByText("Library progress").waitFor();
    await s
      .getByText(/estimated · 1 check/)
      .first()
      .waitFor();
    console.log("Recall, feedback, reload, results, calendar and twin passed");
    current = t;
    await click(t, "Refresh");
    await t.locator(".round-numbers").waitFor();
    assert.match(await t.locator(".round-numbers").innerText(), /1\/1[\s\S]*50%/);
    await t.getByText(/1 confident but incorrect/).waitFor();
    await shot(t, "report");
    await click(t, "Close ticket");
    await t.getByText(/Photosynthesis .*Closed/).waitFor();
    console.log("Worksheet, submission, breakdown and close passed");
    const i = await visit(await create("interview"));
    await click(i, /Mock panel/);
    await i.locator(".rounds select").selectOption("python");
    await click(i, "Start panel");
    async function round(answers) {
      for (const [index, a] of answers.entries()) {
        await i.locator(".rounds textarea").fill(a);
        await click(i, index === 2 ? "Finish and review" : "Next question");
      }
      await i.locator(".round-total").waitFor();
    }
    await round([
      "I am an engineering student. I built a Python project and applied for this role to work on data.",
      "A list is mutable while a tuple is immutable. I can append to a list but a tuple can serve as a dictionary key if its elements are hashable.",
      "I used to rush tests. I now use a checklist and test coverage improved by 20 percent.",
    ]);
    await click(i, "Get a 30-second drill");
    const src = i.locator(".round-note small").first();
    await src.waitFor({ timeout: 65000 });
    console.log("Drill source", await src.innerText());
    await shot(i, "panel");
    if (process.env.REQUIRE_GEMMA) assert.match(await src.innerText(), /gemma/i);
    await click(i, "Repeat panel");
    await round(["Hello.", "I like coding.", "I tend to rush."]);
    await i.getByText(/vs previous/).waitFor();
    await click(i, "Skill selection");
    assert.equal(await i.locator(".rounds button.subject-row").count(), 2);
    assert.deepEqual(errors, []);
    console.log("Mock panel and per-skill history passed");
  } catch (e) {
    console.error(e, errors, current && (await current.locator("body").innerText()));
    process.exitCode = 1;
  } finally {
    for (const id of profiles.reverse()) await req.delete("/api/learners/" + id);
    await req.dispose();
    await b.close();
  }
})();
