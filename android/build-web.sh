#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
export VITE_PLATFORM=android
npm ci --no-audit --no-fund
npm run build
target=../android/app/src/main/assets/web
test -s dist/index.html && test -s dist/ocr/eng.traineddata.gz || exit 1
rm -rf "$target"
mkdir -p "$target"
cp -R dist/. "$target/"
# The standalone companion and browser cache worker are only for the website.
rm -f "$target/OriginStudy-Focus.apk" "$target/sw.js"
# AAPT treats a .gz suffix specially. Package the raw model explicitly so
# Tesseract in the Android WebView can use a stable .traineddata path.
node --input-type=module - "$target/ocr/eng.traineddata" <<'JS'
import {readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {gunzipSync} from "node:zlib";
const name = process.argv[2];
writeFileSync(name,gunzipSync(readFileSync(name+".gz")));
unlinkSync(name+".gz");
JS
