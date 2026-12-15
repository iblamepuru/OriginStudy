const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  const dest = require("node:fs").mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "study-library-"),
  );
  console.log(dest);
  const shot = async (name) => {
    await p.waitForTimeout(180);
    await p.screenshot({ path: dest + "/" + name + ".png" });
  };
  const btn = (n) => p.getByRole("button", { name: n, exact: typeof n === "string" }).first();
  const click = (n) => btn(n).click(),
    wait = (s) => p.locator(s).first().waitFor();
  p.setDefaultTimeout(5500);
  try {
    const url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
    await p.goto(url);
    await wait(".library-link");
    await shot("home");
    await click(/Study library/);
    await wait(".subject-card");
    assert.equal(await p.locator(".subject-card").count(), 19);
    await shot("mobile");
    for (const w of [320, 360, 390, 760, 1024, 1440]) {
      await p.setViewportSize({ width: w, height: 900 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await shot("desktop");
    await p.setViewportSize({ width: 390, height: 844 });
    await click("Science & maths");
    await p.getByLabel("Search library").fill("photosynthesis");
    await click("Photosynthesis");
    await wait(".library-read");
    await shot("biology");
    await p.locator(".check-q").first().getByText("Chlorophyll", { exact: true }).click();
    await p
      .getByText(/Correct\./)
      .first()
      .waitFor();
    await click("My twin");
    await p.getByText("Library progress").waitFor();
    await shot("twin");
    await click(/Photosynthesis/);
    await wait(".library-read");
    assert.equal(await p.locator(".check-q .right").first().innerText(), "Chlorophyll");
    await click("Ask AI tutor");
    await p.locator("option[value=photosynthesis]").waitFor({ state: "attached" });
    assert.equal(await p.getByLabel("Tutor topic").inputValue(), "photosynthesis");
    const resp = p.waitForResponse((r) => r.url().endsWith("/tutor") && r.request().method() === "POST", {
      timeout: 65000,
    });
    await click("Ask");
    const msg = await (await resp).json();
    console.log(msg.inference, msg.answer);
    if (process.env.REQUIRE_GEMMA) assert.equal(msg.inference.source, "generation");
    assert.equal(msg.sources[0].concept, "photosynthesis");
    await wait("[data-source]");
    await shot("answer");
    await click("Overview");
    await click("Edit exam");
    await p.locator("dialog select").first().selectOption("neet-ug");
    await p.locator("input[type=date]").fill("2027-05-01");
    await click("Save changes");
    await wait(".track-plan");
    await shot("neet");
    await click(/Biology/);
    await wait(".reading-link");
    await shot("subject");
    await click("Exam mentor");
    await p.getByText("Study resources for NEET UG").waitFor();
    await shot("mentor");
    await p.goto(url + "?open=library");
    await wait(".subject-card");
    await click("For you");
    assert.equal(await p.locator(".subject-card").count(), 3);
    await shot("foryou");
    await p.goto(url + "revision.html");
    assert.equal(await p.locator("#topic option").count(), 47);
    assert.deepEqual(errors, []);
    console.log("PASS");
  } catch (e) {
    console.log(errors);
    console.error(e);
    await shot("error");
    process.exitCode = 1;
  } finally {
    await b.close();
  }
})();
