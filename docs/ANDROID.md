# OriginStudy on Android

[Judge guide](../README.md) · [Evaluation APK](../OriginStudy.apk) · [Verification and device checklist](VERIFICATION.md)

## What runs where

OriginStudy is a native Android app with a bundled React interface. The install contains a single Kotlin activity, the Android Focus service, the reminder receiver, the release UI, both OCR cores, English recognition data, fonts, revision content and Pocket Lab. The launcher opens the APK's local index. External course and exam links open with Custom Tabs. Profile data, lesson APIs, classes, test scoring, uploaded documents and optional AI inference use a separate OriginStudy server. On-device Gemma is a later phase.

The app uses AndroidX WebKit to serve bundled assets under the reserved secure origin `https://appassets.androidplatform.net/`. It skips the browser service worker. The WebView allows JavaScript and DOM storage, denies file access, blocks mixed content and enables remote debugging only in debug builds. Only the packaged main page, revision page and offline lab are intended for navigation. Scripts and workers come from the package. Camera files and calendar exports use private cache subdirectories and temporary FileProvider grants. The picker provides access to the chosen file. No broad storage or direct calendar permission is needed.

The Android system Back action dismisses the active dialog, profile list, settings or Focus picker, then pops the React stack. A secondary tab returns to the role's main tab. Back from a local revision page uses WebView history. Back from the root exits the activity.

## Run the evaluation APK

Use a trusted test phone, a current Android System WebView and a computer with Python 3.12 and ADB. Use synthetic profiles. Extract the complete ZIP, including frontend/dist. Run the following from the directory containing README.md. The example uses a POSIX shell.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cd backend
../.venv/bin/python -m uvicorn serve:app --host 0.0.0.0 --port 3000
```

Keep this running. Binding to all interfaces exposes the demo API on your network. Use a private network or bind to 127.0.0.1 for USB-only testing. In a second terminal at the project root, check the API and install the signed evaluation build.

```bash
curl http://localhost:3000/health
adb devices
adb reverse tcp:3000 tcp:3000
adb install -r OriginStudy.apk
adb shell am start -n in.originstudy.app/.MainActivity
```

The supplied evaluation APK defaults to `http://localhost:3000` for USB. A fresh debug build defaults to `http://10.0.2.2:3000` for the Android emulator. Choose **Change server** on the connection screen, or **More → Server** when signed in. Pick **USB phone** or **Emulator**, tap **Test connection**, then **Save & connect**. A healthy server returns JSON containing `"status":"ok"`. The first successful launch creates Ravi Kumar and seeds sample data. Reconnect USB forwarding after a cable change. Remove forwarding after the demo with `adb reverse --remove tcp:3000`.

For wireless use, deploy FastAPI behind a trusted HTTPS origin and enter its address without a URL path. Do not expose the unauthenticated evaluation API to the public. Only use servers you control. Changing servers switches the locally remembered profile list. This is a convenience feature, not authentication.

## Build from the project directory

Install JDK 17, Node 20 with npm, Bash, Android SDK Platform 35, Build Tools 35.0.0 and platform-tools. Export ANDROID_HOME or set sdk.dir in android/local.properties. On Windows use a Bash environment with a compatible local SDK. Network access is required on a clean machine to fetch dependencies. If an archive utility lost executable flags, run `chmod +x android/gradlew`.

```bash
cd android
./gradlew assembleDebug
./gradlew testDebugUnitTest
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The checked-in wrapper uses Gradle 8.9 with a distribution checksum. AGP 8.7.3 and Kotlin 2.0.21 compile against SDK 35. The application targets 35 and declares minimum 26. The preBuild task runs `build-web.sh`, which sets VITE_PLATFORM to android, executes npm ci and npm run build, checks the new output, then replaces the generated web asset folder. The legacy companion APK and browser service worker are excluded. A failed frontend build fails the Android task. Do not edit copied assets. The original React sources and app-only components are under frontend/src.

To change the initial server, pass a Gradle property. An address previously saved in the app takes precedence.

```bash
./gradlew assembleDebug -PDEFAULT_SERVER_URL=http://localhost:3000
```

## Release signing and CI

Provide these four values as environment variables or entries in android/local.properties. Environment variables take precedence. Use a privately held release key for any distribution you manage.

| Name | Value |
|---|---|
| ORIGINSTUDY_KEYSTORE | Absolute keystore filename or a path relative to android |
| ORIGINSTUDY_KEYSTORE_PASSWORD | Store password |
| ORIGINSTUDY_KEY_ALIAS | Alias of the signing key |
| ORIGINSTUDY_KEY_PASSWORD | Private key password |

```bash
cd android
./gradlew assembleRelease -PDEFAULT_SERVER_URL=http://localhost:3000
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose app/build/outputs/apk/release/app-release.apk
```

Missing signing values produce an unsigned release output. The supplied APK uses an evaluation signing key. The ZIP includes no private key or signing passwords. Android rejects an update signed with a different certificate. Use a separate test device or preserve needed local data before removing a previous install. The server's records and local profile shortcuts are separate.

The GitHub Actions workflow runs the JVM tests and debug build and uploads the debug APK. A v-prefixed tag also attaches the clearly named debug APK to its GitHub Release. The workflow has not been run on a remote repository.

## Platform bridge

Only the local Android shell exposes these interfaces. Browser flows retain their browser implementations. No AI secret belongs in the APK.

| Interface | Behavior |
|---|---|
| OriginNative.serverUrl, setServerUrl | Read or persist the validated origin. The settings page verifies GET /health before saving. |
| OriginNative.stage, discard | Stage a single development HTTP request in memory and return a random one-use handle. The WebView requests the handle on its asset origin. The native client forwards the selected method, JSON or file bytes and streams the response without following redirects. |
| OriginNative.startListening, stopListening, cancelListening | Ask for microphone access and start, finish or cancel the platform speech recognizer. The originnative:speech event carries kind partial, final or end and text. Dictation can go to the configured Android speech provider. |
| OriginNative.speak, stopSpeaking | Check language support, speak a lesson or feedback and cancel on navigation. Missing voices leave readable text in place. |
| OriginNative.schedule, remindersEnabled | Replace or clear a profile's local reminder queue. The originnative:reminders event reports the profile ID, enabled state and success. |
| OriginNative.shareCalendar, printPage | Hand an ICS file to a compatible calendar or share app. Use the Android print service for a report or worksheet. |
| FocusDevice.apps, read, now, connected, hits | Read eligible launcher apps, private timer state, elapsed realtime, connection state and redirect count. |
| FocusDevice.startSession, store, stopSession | Set up an active interval, update or pause it, or release and clear the session locally. Finish saves full minutes to the owning profile through the focus API. |
| FocusDevice.openAccessibilitySettings, settings, copy | Open the standard Android service settings after disclosure. The legacy settings and clipboard methods remain available. No session code is needed in the integrated app. |

Normal HTTPS requests use fetch, including streaming chat and document uploads. FastAPI allows the asset origin and explicitly listed comma-separated CORS_ORIGINS. The local transport accepts HTTP only for 10.0.2.2, localhost and 127.0.0.1. It allows API requests only to the selected origin and GET /health for local setup. network_security_config.xml enforces the same development hosts. SSL errors are never ignored.

## Reminders, permissions and Focus

Open **Exam planner → Reminder settings & calendar** or the saved placement plan and enable phone reminders. Android 13 and later request notification permission there. AlarmManager uses a ten-minute inexact window. The next alarm wakes the receiver, which posts due reminders and schedules the next one. The queue persists privately and is rearmed on BOOT_COMPLETED after unlock. Android may defer alarms, especially in Doze. Alerts more than an hour late are skipped. Re-open the planner after remote edits so the phone can refresh its snapshot. Force-stop prevents background delivery until the app is relaunched. Revisit reminder settings after a force-stop or permission change.

**Focus mode** is available to students and interview candidates. Use Off for a timer, Block list to pick distractions or Study only to pick the apps to keep. Before enabling the optional service, read the in-app explanation. Android may restrict Accessibility for sideloaded apps. If restricted, leave it off. During an active session the service checks package IDs and sends selected launchable apps to Home. It requests no window contents. Calls, the launcher, Settings, OriginStudy and essential services are exempt. Pause or finish releases apps. The monotonic deadline ends blocking even when the UI is hidden. Reboot ends the session. The disconnected screen can end an outstanding session without saving. Multiple windows, cloned apps, vendor restrictions and unlisted packages can limit blocking.

## Troubleshooting

| Symptom | Check |
|---|---|
| Cannot connect | Test /health on the computer. Check ADB authorization, the port mapping and the correct preset. Physical phones cannot use the emulator host alias. |
| Missing web build on a source checkout | Run npm ci and npm run build in frontend, or run the Gradle build, before starting serve:app. |
| Model disabled | The server still provides built-in guidance. Configure one of the model launchers from the README. Keep provider keys on the server. |
| Speech or microphone unavailable | Check RECORD_AUDIO, installed recognition service, language pack, network and system microphone privacy. Typed answers and generated lab tones remain available. |
| No camera, calendar or print handler | Choose a saved file, share the calendar to a compatible app or install the corresponding Android service. |
| No reminder after reboot | Unlock the phone, verify notification channel access, allow for battery delays and inspect the saved event time in IST. |
| Installer rejects the APK | Check Android version, installer policy, available storage and certificate match. Do not install the retired Focus companion for the main app demo. |
