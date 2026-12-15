const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const req = await request.newContext({ baseURL: url });
  const out = require("node:fs").mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "studio-"),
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
    const path = require("node:path");
    const sample = (name) => path.join(__dirname, "../../docs/samples/", name);
    const day = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    async function check(p, name) {
      await shot(p, name);
      for (const width of [320, 768, 1280, 390]) {
        await p.setViewportSize({ width, height: 844 });
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          name + " " + width,
        );
      }
    }
    const s = await visit(student);
    await s.locator(".st-tools").waitFor();
    await check(s, "dashboard");
    const upload = async (p, planner = false) => {
      await click(p, planner ? /Exam planner/ : /Notes & tests/);
      await p
        .getByLabel(planner ? "Upload planner" : "Upload notes")
        .setInputFiles(sample(planner ? "planner.csv" : "biology.txt"));
      await p.getByText(/Check the text before/).waitFor();
      if (!planner) await p.getByLabel("Topic", { exact: true }).fill("Biology");
      await click(p, planner ? "Preview schedule" : "Summarise and save");
      await p
        .getByText(planner ? "Save schedule" : "Short notes", { exact: true })
        .waitFor({ timeout: 60000 });
    };
    await upload(s);
    await check(s, "notes");
    await click(s, "100 marks");
    await click(s, "Start practice test");
    await s.getByLabel("Answer 21", { exact: true }).waitFor();
    await click(s, "Check against answer guide");
    assert.equal(await s.locator(".studio .st-key").count(), 21);
    await s.goto(url);
    await upload(s, true);
    await check(s, "preview");
    await click(s, "Save schedule");
    await s.locator(".st-count").waitFor();
    await check(s, "schedule");
    await s.locator(".studio summary").first().click();
    const download = s.waitForEvent("download");
    await click(s, "Download calendar");
    await (await download).saveAs(out + "/events.ics");
    assert.ok(
      require("fs")
        .readFileSync(out + "/events.ics", "utf8")
        .includes("BEGIN:VALARM"),
    );
    console.log("Notes, 100-mark paper, timetable and calendar passed");
    const t = await visit(teacher);
    await upload(t);
    await click(t, "Review test");
    await t.getByLabel(/Due by end/).fill(day);
    await click(t, "Assign test to class");
    await t.getByText(/Test assigned/).waitFor();
    await s.goto(url + "?open=studio");
    await click(s, /Biology.*Due/);
    for (let j = 1; j <= 5; j++)
      await s.getByLabel("Answer " + j, { exact: true }).fill("Chlorophyll absorbs light");
    await click(s, "Submit once for grading");
    await s.getByText("Submitted for teacher review.").waitFor();
    assert.equal(await s.locator(".st-question .st-key").count(), 0);
    await t.reload();
    await click(t, /Notes & tests/);
    await click(t, /Biology.*submitted/);
    await t.getByLabel("Marks out of 2").first().waitFor();
    for (const field of await t.getByLabel("Marks out of 2").all()) await field.fill("2");
    await t.getByLabel("Feedback").fill("Review roots");
    await click(t, "Return marks");
    await t.getByText("Marks returned.").waitFor();
    await s.goto(url + "?open=studio");
    await click(s, /Biology.*Graded/);
    await s.getByText("Review roots").waitFor();
    await check(s, "graded");
    console.log("Teacher assignment, student submission, teacher review and returned grade passed");
    const i = await visit(await create("interview"));
    await click(i, "Set role & rate skills");
    await i.getByLabel("Job role").fill("Data Analyst");
    await i.getByLabel(/Interview date and time/).fill(day + "T16:30");
    await click(i, "Suggest skills for this role");
    await i.locator(".st-options").first().waitFor({ timeout: 60000 });
    await i.locator(".st-options").first().locator("button").first().click();
    await i.locator(".st-options").last().locator("button").last().click();
    await click(i, "Save placement plan");
    await i.getByText("Daily plan").waitFor();
    await check(i, "skills");
    await click(i, "Teach me the basics");
    await i.getByText("Foundations", { exact: true }).waitFor({ timeout: 60000 });
    await check(i, "lesson");
    await i.goto(url);
    await i.locator(".st-count").waitFor();
    await check(i, "coach");
    await click(i, "HR & technical interview");
    for (const mode of ["HR", "Technical"]) {
      await click(i, mode);
      await click(i, "Start interview");
      for (let j = 1; j <= 3; j++) {
        await i.getByText(new RegExp("Question " + j + " of 3")).waitFor({ timeout: 65000 });
        await i
          .getByLabel("Your answer")
          .fill("I used SQL to prepare reports and checked the results against the original totals.");
        await click(i, j === 3 ? "Finish interview" : "Submit answer");
      }
      await i.getByText("New interview").waitFor({ timeout: 65000 });
      await check(i, mode);
      await click(i, "New interview");
    }
    assert.deepEqual(errors, []);
    console.log("Skills, rating, live countdown and both three-question interviews passed");
  } catch (e) {
    console.error(e, errors, current && (await current.locator("body").innerText()));
    process.exitCode = 1;
  } finally {
    for (const id of profiles.reverse()) await req.delete("/api/learners/" + id);
    await req.dispose();
    await b.close();
  }
})();
