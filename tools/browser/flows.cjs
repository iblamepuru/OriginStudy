// Runs against a disposable local demo. It creates synthetic learner records.
const fs = require("node:fs");
const output = fs.mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "originstudy-")) + "/";
console.log("Screenshots", output);
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const path = output,
  url = process.env.DEMO_URL || "http://127.0.0.1:3000/";
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 130));
  });
  p.setDefaultTimeout(5500);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = async (name) => btn(name).first().click(),
    loc = (s) => p.locator(s),
    wait = async (s) => loc(s).first().waitFor(),
    shot = async (name) => p.screenshot({ path: path + name + ".png" }),
    text = async (s) => p.getByText(s, { exact: false }).first().waitFor();
  try {
    await p.setViewportSize({ width: 900, height: 370 });
    await p.setContent(
      '<meta name="viewport" content="width=device-width"><div style="padding:50px;font:52px/1.6 Arial">Frequency = 500 Hz<br>Amplitude = 5 V<br>Frequency = 1000 Hz</div>',
    );
    await shot("ocr");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(url);
    await wait(".path-row");
    await click("Snap & Learn");
    await wait(".scanner");
    await loc('input[aria-label="Choose image"]').setInputFiles(path + "ocr.png");
    // The OCR assets can take longer than the default timeout on a cold first load.
    await p.getByRole("button", { name: "Read text", exact: true }).first().waitFor({ timeout: 20000 });
    await click("Read text");
    await p.waitForFunction(() => document.querySelector("main textarea").value.length > 0, null, { timeout: 30000 });
    console.log("ocr", await loc("main textarea").inputValue());
    await click("Check my working");
    await text("Step 3");
    await shot("scanned");
    console.log("step checked");
    await click("Overview");
    await click("Edit exam");
    await loc("input[type=time]").fill("14:30");
    await click("Save changes");
    await text("14:30 IST");
    await p.reload();
    await text("14:30 IST");
    console.log("saved");
    await click("Focus mode");
    await click("Start timer");
    await p.waitForTimeout(1600);
    await click("Pause");
    await click("Finish & save");
    await text("Session saved");
    await click("Back to overview");
    await click("AI tutor");
    await loc('input[placeholder*="Ask"]').fill("Why does aliasing happen?");
    await click("Ask");
    await loc(".check-q").first().waitFor({ timeout: 60000 });
    await loc(".check-q .option").first().click();
    await text("first answer");
    console.log("tutor");
    await click("Overview");
    await click("Lecture notes");
    await loc("main textarea").fill(
      "Sampling means measuring a signal at regular intervals. The Nyquist rate is twice the highest frequency. Aliasing makes high frequencies look like low frequencies.",
    );
    await click("Make revision notes");
    await p.getByText("flashcards in your review deck").first().waitFor({ timeout: 60000 });
    await loc(".check-q .option").first().click();
    await text("first answer");
    console.log("lecture");
    await click("Overview");
    await click("What-if simulator");
    await wait(".compare");
    await shot("whatif");
    await click("My twin");
    await wait(".twin-concept");
    await shot("twin");
    await click("Exam mentor");
    await wait(".banner");
    await shot("mentor");
    await click("Overview");
    await loc('[aria-label="App language"]').selectOption("hi");
    await text("फोकस मोड");
    await shot("hindi");
    await loc(".path-row").nth(2).click();
    await click("Learn: micro-lesson");
    await p.getByText("सिग्नल").first().waitFor({ timeout: 60000 });
    console.log("hindi");
    await loc('[aria-label="App language"]').selectOption("en");
    await click("Overview");
    await click("Switch profile");
    await click("New profile");
    await click("Teacher");
    await click("Start teaching");
    await click("Grading");
    await wait(".scanner");
    await loc('input[placeholder="Student name"]').fill("Test student");
    await loc("main textarea").fill(
      "A sampling rate at least twice the highest frequency avoids aliasing and allows reconstruction.",
    );
    await click("Grade");
    await click("Approve");
    await text("Final:");
    console.log("teacher");
    await click("Switch profile");
    await click("New profile");
    await click("Interview");
    await click("Start interview prep");
    await text("Use this job");
    console.log("interview");
    await click("Switch profile");
    await p.getByText("Ravi Kumar · demo").click();
    await text("14:30 IST");
    await click("Switch profile");
    await click("New profile");
    await loc("select").nth(1).selectOption("class-9");
    await loc("input[type=date]").fill("2027-03-01");
    await click("Open exam mentor");
    await text("Study resources for Class 9");
    console.log("school");
    assert.deepEqual(errors, []);
    console.log("all passed");
  } catch (e) {
    console.log(errors, (await loc("body").innerText()).slice(-1150));
    console.error(e);
    await shot("fail");
    process.exitCode = 1;
  } finally {
    await b.close();
  }
})();
