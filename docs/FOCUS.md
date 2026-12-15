# Focus mode

**The standalone companion below is superseded.** Install the [single OriginStudy APK](../OriginStudy.apk). Choose Focus mode in a student or interview profile. Start, pause and finish directly inside OriginStudy. See [Android setup](ANDROID.md) for permission, timing and privacy details.

## Archived companion instructions

The rest of this document applies only to the older web plus companion workflow. The android-focus directory remains available for compatibility tests.

Use **Focus mode** from a student's Overview, a non-ECE student's Exam mentor, or the interview coach. The direct web route is `/?open=focus` on a student or interview profile. Teachers keep their existing tools.

## Try it on Android

1. Install the supplied **OriginStudy-Focus.apk** debug build on a permitted test phone running Android 8 or newer with a current Android System WebView. The APK is a standalone offline focus companion. The full learning app runs in the browser.
2. In the companion, switch between **Study focus** and **Interview focus**. Pick 25 minutes, 1, 2 or 3 hours, a custom 1–720 minutes, or **Stopwatch**. You can also send the duration and role from the web with **Open Android app** in Android Chrome. A link never starts blocking, and an existing session takes priority.
3. In **App blocking**, choose **Block list** and select distractions. Or choose **Study only** and select the apps to keep, such as Notes, Calculator, a PDF reader and the browser running OriginStudy. This covers other launchable apps shown in the picker. Check the count. Off runs the timer alone.
4. Tap **Set up Accessibility** and read the disclosure. If you agree, open Android Settings and enable **OriginStudy Focus** under installed or downloaded accessibility services. Return and check for **Accessibility connected**. Availability varies by device, installer and management policy. If the phone restricts this service, keep it off and use timer-only mode.
5. Start the session. A blocked app can appear briefly before the phone returns to Home. **Pause**, **Finish & save** or timer expiry releases apps. Use **Add 15 min** during a countdown up to the 12-hour limit. The stopwatch also stops at 12 hours. To revoke access anytime, disable OriginStudy Focus in Android Accessibility settings.
6. After finishing, tap **Copy last session code**. In the matching web profile open Focus mode → **Import a phone session**, paste the code and save. Do this before the next session replaces the code. The profile gets full minutes on the date of import in India. Reimporting the same session on that profile does not double-count it.

Web sessions are independent. The browser cannot control installed apps. Its optional tab-change and motion pauses work while the focus screen is mounted. The timer uses browser storage per profile, and saving uses the FastAPI focus endpoint. Use a single timer for each study period. Session records are self-reported and unsuitable as proof of attendance or hackathon telemetry.

## Privacy and operating limits

- The companion has no internet permission. Android binds its optional service through BIND_ACCESSIBILITY_SERVICE. It uses package names from window-change events and a Home action. It never requests window contents, screen capture, gestures, device administrator rights or an overlay.
- The selected package IDs, local timer, redirect count and latest code stay in private app storage. An optional clipboard code contains role, random session ID, duration and redirect count. It excludes app names, notes and profile identifiers. Anyone with the code can read it. The browser sends only the ID, seconds and count to the student's or candidate's own activity endpoint.
- The service excludes OriginStudy Focus, launcher, Settings, dialer and critical Android packages. The list covers visible launchable packages at session setup. Review it after installing apps. It cannot filter websites, suppress notifications, block every system or work-profile window, or prevent uninstall. Multi-window, cloned apps and manufacturer battery controls can affect behavior. If Android stops the service, blocking stops. A reboot ends the session and resets local selections and the last code.
- A monotonic device clock governs the deadline. Each app event checks expiry independently of WebView redraws. A phone link only accepts a role, timer mode and bounded minutes. The packaged page uses bundled assets with a script hash policy, no external navigation and no network access.

## Device test before the demo

Use an ordinary nonessential app and a one-minute countdown. Confirm that the selected app returns to Home and an allowed study app opens. Verify Settings and Phone remain reachable. Pause, confirm the selected app opens, resume and let the timer expire with the companion in the background. Repeat with Study only, then disable the service. Check the interview stopwatch, code import and repeat import. No real iQOO or Android emulator was available for this build. App switching and vendor-specific settings require that device check.

## Rebuild and verification

Use JDK 17 or 21, Python 3, Android SDK Platform 35 and Build Tools 35.0.0 on Linux. Set ANDROID_HOME to the SDK. From the repository root run

```sh
(cd frontend && npm ci)
bash android-focus/build.sh
(cd frontend && npm run build)
```

The script runs JVM policy tests, bundles the same React controls into an offline page, compiles Java, aligns and debug-signs the APK, and verifies the signatures. It writes frontend/public/OriginStudy-Focus.apk. The signing key is kept outside the project under ~/.android. For distribution use a private release key and review Android Accessibility policy and disclosure requirements. A separately signed build cannot update the supplied debug build in place.

With the API and built frontend running against a disposable test database on port 3000 (or set DEMO_URL), run

```sh
(cd tools/browser && npm ci && CHROMIUM=/usr/bin/chromium node focus.cjs)
```

This uses the actual packaged HTML with a simulated Android bridge. It checks both app-list modes, simulated permission setup, the two-hour countdown, code transfer, custom durations, extension, stopwatch, saved activity, role access and mobile layout. The JVM tests check essential-app exemptions, both lists, invalid selections, pause, expiry, stopwatch bounds and reboot.

### Reference and tools

[Regain's public website](https://regainapp.ai/) informed the timed app selection behavior. [Craft Anything](https://github.com/storytold/craft-anything) v0.7.0 opened the signed-out public reference in clean-room mode at 390 × 844. Its Android package inspector also verified the new APK. The OriginStudy UI, code and app identity are original. The reference app's binaries and assets are not bundled.

```sh
craft-anything-cli --clean-room --allow-run web-site-open --url https://regainapp.ai/ --width 390 --height 844 --signed-in false
craft-anything-cli --deep android-package-show --path "$PWD/frontend/public/OriginStudy-Focus.apk"
```

The shipped debug build has package ID in.originstudy.focus, version 1.0, minimum SDK 26, target SDK 35 and SHA-256 `97edcf7cfe48eb62346300aaf6d92b93167275ed0d590fe7008c40a6e6ef341d`. The fingerprint changes on rebuild. Android apksigner verified v2 and v3. Bundled library and font license notices are inside the APK at assets/NOTICE.txt.
