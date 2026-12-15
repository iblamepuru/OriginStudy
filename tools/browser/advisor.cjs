const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const req = await request.newContext({ baseURL: url });
  const out = require("node:fs").mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "advisor-"),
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
    const stem = "/classes/" + room.id + "/tickets";
    const ticket = await post("/" + teacher.id + stem, { topic: "photosynthesis" });
    await post("/" + student.id + stem + "/" + ticket.id + "/reply", {
      answers: [2, 0],
      confident: [true, false],
    });
    async function source(p, name) {
      const label = p.locator(".ad-source").first();
      await label.waitFor({ timeout: 61000 });
      const value = await label.innerText();
      console.log(name, value);
      await shot(p, name);
      if (process.env.REQUIRE_GEMMA) assert.match(value, /gemma/i);
      if (process.env.FALLBACK) assert.match(value, /Built-in guidance/);
      for (const width of [320, 768, 1280, 390]) {
        await p.setViewportSize({ width, height: 844 });
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          name + " " + width,
        );
      }
    }
    async function advise(p, name) {
      await p.locator(".advisor-banner").waitFor();
      await shot(p, name + "-home");
      await click(p, "Ask advisor");
      await click(p, "5 min");
      if (name === "teacher") await click(p, "Teach");
      if (name === "student") await click(p, "Practise");
      await click(p, "Recommend a next step");
      await source(p, name + "-advice");
      assert.ok((await p.locator(".ad-option").count()) > 0);
      await click(p, "Open suggested task");
      await p.locator(".ad-decision").waitFor({ state: "detached" });
      if (await p.getByText(/Preparing your three-minute plan/).count()) {
        await p.locator(".ad-step").first().waitFor({ timeout: 61000 });
      }
      await p.goto(url);
    }
    const s = await visit(student);
    await advise(s, "student");
    await click(s, "AI viva");
    await s.locator(".ad-picker select").selectOption("photosynthesis");
    await s
      .locator("main textarea")
      .fill("Plants need light and water, and I think their oxygen comes from carbon dioxide.");
    await click(s, "Get feedback");
    await source(s, "viva");
    await click(s, "Answer follow-up");
    await s
      .locator("main textarea")
      .fill("The oxygen comes from splitting water. Carbon dioxide supplies carbon for the sugars.");
    await click(s, "Review second attempt");
    await source(s, "viva-second");
    await click(s, "Start over");
    assert.equal(await s.locator("main textarea").inputValue(), "");
    const t = await visit(teacher);
    await advise(t, "teacher");
    await click(t, /Exit tickets/);
    await click(t, /Class results/i);
    await click(t, /Plan a 3-minute/);
    await source(t, "lesson-plan");
    assert.equal(await t.locator(".ad-step").count(), 3);
    await t.getByText(/Most common wrong answer .*Haemoglobin/).waitFor();
    const i = await visit(await create("interview"));
    await advise(i, "interview");
    await click(i, "Answer workshop");
    await i.locator(".ad-picker select").selectOption("python");
    await i.locator("main textarea").fill("A list is mutable.");
    await click(i, "Get feedback");
    await source(i, "first-draft");
    await click(i, "Revise my answer");
    await i
      .locator("main textarea")
      .fill(
        "A list is mutable. I append tasks to my list. A tuple is immutable and can hold fixed coordinates.",
      );
    await click(i, "Review second attempt");
    await source(i, "revision");
    assert.match(await i.locator(".ad-metrics strong").innerText(), /35 → 100/);
    assert.deepEqual(errors, []);
    console.log("All roles passed");
  } catch (e) {
    console.error(e, errors, current && (await current.locator("body").innerText()));
    process.exitCode = 1;
  } finally {
    for (const id of profiles.reverse()) await req.delete("/api/learners/" + id);
    await req.dispose();
    await b.close();
  }
})();
