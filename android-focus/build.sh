#!/usr/bin/env bash
# Local debug APK. Requires a full JDK 17+, Python 3, Android SDK 35 and npm ci in frontend.
set -euo pipefail
cd "$(dirname "$0")"
tools="${TOOLS_DIR:-${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/35.0.0}"
platform="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
lib="$tools/lib"
if [[ -f "$tools/d8.jar" ]]; then lib="$tools"; fi
export LD_LIBRARY_PATH="$tools:$tools/lib64:${LD_LIBRARY_PATH:-}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{classes,assets,dex,test}
compiler=(java -m jdk.compiler/com.sun.tools.javac.Main)
"${compiler[@]}" -d "$tmp/test" src/FocusRules.java tests/FocusTest.java
java -ea -cp "$tmp/test" in.originstudy.focus.FocusTest
../frontend/node_modules/.bin/esbuild ../frontend/src/native-focus.tsx --bundle --target=chrome80 \
    --jsx=automatic --format=iife --minify --legal-comments=inline --outfile="$tmp/app.js"
for dep in react react-dom scheduler lucide-react @fontsource-variable/dm-sans; do
    printf '\n%s\n' "$dep" >> "$tmp/assets/NOTICE.txt"
    cat "../frontend/node_modules/$dep/LICENSE" >> "$tmp/assets/NOTICE.txt"
done
python3 - "$tmp" <<'PY'
from pathlib import Path
from base64 import b64encode
import hashlib,sys
tmp=Path(sys.argv[1])
js=(tmp/'app.js').read_text().replace('</script',r'<\/script')
css=(tmp/'app.css').read_text()
checksum=b64encode(hashlib.sha256(js.encode()).digest()).decode()
font=b64encode(Path('../frontend/node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2').read_bytes()).decode()
(tmp/'assets/index.html').write_text(f"""<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-{checksum}'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<title>OriginStudy Focus</title><style>
@font-face{{font-family:DM;src:url(data:font/woff2;base64,{font}) format('woff2');font-weight:100 1000}}
body{{margin:0;background:#f7f8fc;font-family:DM,sans-serif;padding:16px 12px 32px}}
header{{font-weight:800;font-size:19px;letter-spacing:-.5px;color:#27253e;max-width:480px;margin:0 auto 14px}}
header span{{color:#6044e6}}
{css}</style></head><body><header>OriginStudy <span>Focus</span></header><main id="app"></main><script>{js}</script></body></html>""")
PY
"$tools/aapt2" compile --dir res -o "$tmp/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$tmp/assets" -o "$tmp/raw.apk" "$tmp/resources.zip"
"${compiler[@]}" -source 8 -target 8 -classpath "$platform" -d "$tmp/classes" src/*.java
java -cp "$lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/in/originstudy/focus/*.class
python3 - "$tmp" <<'PY'
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys
d=Path(sys.argv[1])
with ZipFile(d/'raw.apk','a',compression=ZIP_DEFLATED) as apk:
    apk.write(d/'dex/classes.dex','classes.dex')
PY
"$tools/zipalign" -f 4 "$tmp/raw.apk" "$tmp/aligned.apk"
key="$HOME/.android/originstudy-debug.jks"
mkdir -p "$HOME/.android"
if [[ ! -f "$key" ]]; then
    keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias originstudy \
        -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=OriginStudy Debug"
fi
java -jar "$lib/apksigner.jar" sign --ks "$key" --ks-pass pass:android --key-pass pass:android \
    --v4-signing-enabled false --out "$tmp/signed.apk" "$tmp/aligned.apk"
java -jar "$lib/apksigner.jar" verify --verbose "$tmp/signed.apk"
"$tools/aapt2" dump badging "$tmp/signed.apk" | head -n 10 || true
cp "$tmp/signed.apk" ../frontend/public/OriginStudy-Focus.apk
