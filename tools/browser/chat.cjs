const { chromium, request } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const req = await request.newContext({ baseURL: url });
  const out = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "chat-"));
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
    const cases = [
      [student, "Explain photosynthesis in simple terms.", "Where does the oxygen come from?", "Open lesson"],
      [teacher, "What should I reteach next?", "Give me a paired activity.", "Reteach Photosynthesis"],
      [
        await create("interview"),
        "Ask me a Python question.",
        "Lists can be changed but tuples are immutable. How can I improve my answer?",
        "Practise this answer",
      ],
    ];
    for (const [l, first, follow, label] of cases) {
      const p = await visit(l);
      await p.locator(".advisor-banner").waitFor();
      const role = l.role;
      const field = p.getByLabel("Message assistant");
      const launch = () => click(p, "Open assistant chat");
      if (role === "student") {
        await p.goto(url + "?open=chat");
        await field.waitFor();
      } else await launch();
      await shot(p, role + "-start");
      await click(p, first);
      for (const n of [0, 1]) {
        if (n) {
          await field.fill(follow);
          await field.press("Enter");
        }
        const reply = p.locator("article.os-reply").nth(n);
        await reply.waitFor({ timeout: 63000 });
        const source = await reply.locator(".os-attribution").innerText();
        console.log(role, n, source, await reply.locator("p").first().innerText());
        await shot(p, role + "-" + n);
        if (process.env.REQUIRE_GEMMA) assert.match(source, /gemma/i);
        if (process.env.REQUIRE_STREAM) assert.match(source, /s to start/);
        if (process.env.REQUIRE_QWEN) assert.match(source, /qwen4/i);
        if (process.env.FALLBACK) assert.match(source, /Built-in guidance/);
        await reply.locator("summary").click();
        if (role === "teacher") assert.match(await reply.locator("details").innerText(), /Haemoglobin/);
        await reply.locator("summary").click();
        for (const width of [320, 360, 390, 768, 851, 1024, 1201, 1280, 1440, 390]) {
          await p.setViewportSize({ width, height: 844 });
          const sizes = await p.evaluate(() => [
            document.documentElement.scrollWidth,
            document.querySelector(".os-scroll").scrollWidth -
              document.querySelector(".os-scroll").clientWidth,
          ]);
          assert.ok(sizes[0] <= width + 1 && sizes[1] <= 1, role + " " + width + " " + sizes);
        }
      }
      await p.locator(".os-reply").last().getByRole("button", { name: label, exact: true }).click();
      await p.locator("dialog[open]").waitFor({ state: "detached" });
      await p.locator(".reader-title").waitFor();
      console.log("Destination", await p.locator(".reader-title").innerText());
      await launch();
      assert.equal(await p.locator(".os-reply").count(), 2);
      await click(p, "New chat");
      await click(p, "Clear chat");
      await p.locator(".os-welcome").waitFor();
      assert.equal(await p.locator(".os-reply").count(), 0);
      await click(p, "Close chat");
      if (role === "student") {
        await launch();
        // Simulate a slow server and ensure cancelling restores the draft.
        let release;
        const blocked = new Promise((resolve) => {
          release = resolve;
        });
        await p.route("**/chat", async (route) => {
          await blocked;
          await route.abort().catch(() => {});
        });
        await field.fill("Try again later");
        await click(p, "Send message");
        await click(p, "Stop waiting");
        release();
        assert.equal(await field.inputValue(), "Try again later");
        await click(p, "Close chat");
        await p.evaluate((teacher) => {
          const list = JSON.parse(localStorage.getItem("originstudy.profiles"));
          localStorage.setItem("originstudy.profiles", JSON.stringify([...list, teacher]));
        }, teacher);
        await click(p, "Switch profile");
        await click(p, /Demo teacher · teacher/);
        await p.locator(".advisor-banner").waitFor();
        await launch();
        await p.getByRole("dialog", { name: "Teaching assistant" }).waitFor();
        assert.equal(await field.inputValue(), "");
        assert.equal(await p.locator(".os-reply").count(), 0);
        console.log("Cancellation and profile reset passed");
      }
    }
    assert.deepEqual(errors, []);
    console.log("Chat passed for all three roles");
  } catch (e) {
    console.error(e, errors, current && (await current.locator("body").innerText()));
    process.exitCode = 1;
  } finally {
    for (const id of profiles.reverse()) await req.delete("/api/learners/" + id);
    await req.dispose();
    await b.close();
  }
})();
