# OriginStudy Android verification

[Feature guide](../README.md) · [Judge PDF](../Judge-Guide.pdf) · [Gallery](GALLERY.md) · [Android setup](ANDROID.md)

**15 December 2026 · version 1.0.1 · package in.originstudy.app**

The signed [evaluation APK](../OriginStudy.apk) is 8,163,461 bytes. APK Signature Scheme v2 verification succeeded. The manifest declares minimum API 26 and target API 35. The release opens with the USB server preset. The signing key is held separately.

```text
SHA-256  af6ac5fa0082d559bc03b0a62a3e63e89877f493cc118b3a1d78affc44049b37
```

## Android 16 launch fix

The original signed APK crashed on launch in an Android 16 emulator. The system bar controller was requested before the window had created its decor view. This can occur on Android 15 and 16. Version 1.0.1 installs the root view first. The Android 16 [cold-start test](../android/launch-test/StartupTest.java) reproduced the exception in 1.0 and passed in 1.0.1. The emulator accepted the signed update without an uninstall. [Crash and regression logs](checks/launch-android16.txt)

**Full launch on a phone remains unverified.** On this software-emulated Android 16 image, version 1.0.1 passed the original failure point and then the image's native WebView 133.0.6943.137 process failed. Android's standalone WebView test app also failed at the same location in libwebviewchromium.so. A fresh emulator configuration reproduced the WebView failure. The emulator could not verify the first usable screen. On a physical phone with current Android System WebView, launch without a server and check that the offline screen stays open, then connect FastAPI and try again.

The framework test exercises the Activity and checks the local URL using Robolectric. The 61 gallery captures use mobile Chromium. No physical POCO or iQOO phone was available. Testing the camera, sensors, background restrictions and manufacturer-specific behavior still requires hardware.

To repeat the optional framework test, run the following in the android directory with JDK 21, Android SDK 35 and Node 20 installed. Robolectric downloads the Android 16 framework on the first run.

```bash
bash gradlew -I launch-test/init.gradle :app:testDebugUnitTest --tests '*StartupTest*'
```

## Acceptance checklist

Each row records the full criterion. A successful partial check is described in the evidence column. The last column is a practical test plan for the phone or emulator.

| # | Criterion | Result | Evidence and remaining check |
|---|---|---|---|
| 1 | One-command debug build | **Pass** | Ran `./gradlew assembleDebug` in android from a clean source copy with dependency caches available. There was no node_modules, dist, generated OCR, copied UI or previous build. Gradle produced app/build/outputs/apk/debug/app-debug.apk. |
| 2 | Android 8–15 install and Ravi's Overview | **Not tested** | Verified the signed manifest and Ravi’s screen in the packaged UI. Install on Android versions 8 through 15 with current WebView, connect and launch the app. Check the first profile and display insets. |
| 3 | Emulator connection and server loss | **Not tested** | Server error, revision, USB preset, health check and reconnection passed with simulated transport. On the emulator, select 10.0.2.2 port 3000. Stop FastAPI, request data, restore it and tap Try again. |
| 4 | Create and switch all three roles | **Not tested on device** | **UI test passed.** The default student, teacher and interview profiles were created on FastAPI. The test switched back to Ravi. Repeat from the avatar menu on the phone, relaunch and check each profile. |
| 5 | Pocket Lab microphone | **Not tested** | Synthetic 330 Hz and denied-input cases passed in the browser. On a phone, grant microphone access from the lab, hum at two pitches and check the measured change. Repeat with access denied. |
| 6 | Camera capture and on-phone OCR | **Not tested** | The packaged English OCR engine read [sample working](snap-test.png) and the server identified Step 3. Photograph the printed sample from Snap & Learn and repeat using the gallery. |
| 7 | Native mock interview and viva dictation | **Not tested** | Simulated partial and final transcripts populated technical interview and viva answers. Speak into a mock panel and a viva on Android. Check the editable transcript, stop and cancel. |
| 8 | Lesson speech output | **Not tested** | The simulated bridge received text from Listen in the viva. Tap Listen on a lesson with a supported voice, leave the screen and verify playback stops. Also try a missing voice. |
| 9 | Planner notification after restart | **Not tested** | The test received a reminder queue and calendar data with a VALARM. Enable notifications and schedule two future reminders. Check the first alert, reboot and unlock before the second. Allow for inexact alarms. |
| 10 | Focus blocks and releases an app | **Not tested** | JVM rules and simulated app selection, start, pause and finish passed. On a consenting test phone enable the optional Accessibility service. Choose a nonessential test app, check redirection, then verify access after pause, finish and expiry. |
| 11 | System Back follows app history | **Not tested** | The JavaScript back handler passed screen transitions. Use the Android gesture and system button with the app picker, profile menu, a nested lesson, revision and root. Check that exit occurs only at root. |
| 12 | Existing regressions plus CORS | **Pass** | 121 existing backend tests plus one CORS test, eight Playwright suites, two Focus tests preserving all 12 original assertions and two server-policy tests passed. Existing test expectations are unchanged. |

## Captured results

| Check | Result | Output |
|---|---|---|
| Initial 1.0 clean debug build | 36 tasks, successful in 22 s | [Gradle log](checks/debug-final.log) |
| Signed release | 48 tasks, successful in 28 s | [Gradle log](checks/release.log) · [signature and manifest](checks/signature.txt) |
| 1.0.1 debug build and JVM unit tests | Build succeeded, 4 passed, 0 failures, 0 skipped | [Gradle log](checks/android-1.0.1.log) · [Focus XML](checks/TEST-in.originstudy.app.focus.FocusTest.xml) · [server policy XML](checks/TEST-in.originstudy.app.ServerPolicyTest.xml) |
| FastAPI and SQLite | 122 passed in 19.75 s, one upstream deprecation warning | [pytest log](checks/pytest.log) |
| Browser regression | All eight suites passed with built-in guidance | [Playwright log](checks/browser-ok.log) |
| UI from signed APK | 36 captures, no uncaught page errors | [1.0.1 capture log](checks/bundled.log) · [script](../tools/browser/android.cjs) · [gallery](GALLERY.md) |

The Android 16 framework test ran on JDK 21. The Android build used JDK 17, Android SDK 35, Gradle 8.9 and Node 24.22.3. CI specifies Node 20. Build times describe one cached environment. npm reported install-script notices and Vite flagged a large chunk. The GitHub workflow and tag release were not executed remotely.

The extra UI test extracted the signed APK's web assets, served them at the Android asset origin in Playwright and routed simulated local requests to a real disposable FastAPI server. The dashboard fit widths of 320, 360, 390 and 412 CSS pixels. The test checked for horizontal overflow at each capture. It verified the absence of a service worker, document uploads, OCR, calendar generation and profile transitions. The two 503 responses in the log simulate a disconnected server. A 422 response occurred when the candidate omitted a job description. The test then supplied the description and obtained a résumé comparison.

The 17 packaged UI assets were compared with the build output. All 17 are byte-identical between 1.0 and 1.0.1. The backend, web regression and gallery results are from the 1.0 run. The packaged UI checks were repeated with the signed 1.0.1 APK. The update changes only Android startup and version metadata in the installed app. The browser service worker and old companion APK are excluded. The English OCR data is explicitly decompressed at build time to preserve its filename and contents through Android packaging.

## Reproduce the checks

Use the [setup guide](ANDROID.md) and a disposable database with sample profiles. The browser checks assume a server at http://127.0.0.1:3000/ and the built frontend. Start the server in another terminal as described in the [README](../README.md#quick-start). Leave model credentials unset for these examples.

```bash
# Run from the project root with the Python environment from Quick start
.venv/bin/python -m pip install -r backend/requirements-dev.txt
(cd backend && ../.venv/bin/python -m pytest -q)
(cd android && ./gradlew assembleDebug && ./gradlew testDebugUnitTest)
cd tools/browser
npm ci
npx playwright install chromium
npm test
APK=../../OriginStudy.apk node android.cjs
```

The last command requires Python 3 on the path. Use SHOTS to select an empty screenshot directory. The optional CHROMIUM variable selects a compatible installed browser.

## Changes by area

| Area | Added or changed |
|---|---|
| Build and distribution | android Gradle settings, root and app build files, wrapper scripts and JAR, gradle.properties, build-web.sh, .gitignore, [CI workflow](../.github/workflows/android.yml), signed evaluation APK and refreshed frontend/dist. |
| Android runtime | [Manifest](../android/app/src/main/AndroidManifest.xml), MainActivity.kt, NativeBridge.kt, Transport.kt and ReminderReceiver.kt under android/app/src/main. Included launcher and reminder icons, system bar styles, FileProvider paths, service config and network security policy. |
| Focus | Java Device, FocusRules and FocusService under the app's focus package, Kotlin FocusBridge, JUnit FocusTest and ServerPolicyTest. Retained the previous companion source and marked it superseded in [Focus notes](FOCUS.md). |
| Client and navigation | Added platform.ts, AndroidShell.tsx and android.css under frontend/src. Updated main.tsx, api.ts, App, Dashboard, Profiles, Phone, Focus and FocusPanel. Studio uploads and studioApi already called the shared request function. |
| Android actions in shared screens | Updated speech.ts, Scanner, Schedule, Advisor, Assistant, Insights, Placement, Recall, StudentTools, TeacherTools and Tickets for platform actions, printing, navigation and speech handling. |
| Server | Added CORS in [backend/app/main.py](../backend/app/main.py) and a [new test](../backend/tests/test_android.py). Core study and AI logic was retained. |
| Demonstration and evidence | README, Judge-Guide.pdf, LICENSES.md, docs/ANDROID.md, GALLERY.md, VERIFICATION.md, checks, screens, examples and tools/browser/android.cjs. |

## Before judging on the iQOO

Use a private server and synthetic records. No hosted endpoint or live model credentials are bundled. Check the selected server after reconnecting USB and repeat the reverse mapping if needed. On the competition phone, measure start time, OCR latency, network recovery, battery and memory during a representative study session. Verify reminder timing under the vendor battery policy. Record the phone model, Android version, WebView version and test results alongside this checklist. HackTracker and iQOO-specific performance were not measured here.
