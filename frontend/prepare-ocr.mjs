// Keep all recognizer assets on the same origin and load them only on demand.
import { copyFile, mkdir } from "node:fs/promises";
const dest = "public/ocr/";
await mkdir(dest, { recursive: true });
for (const path of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
])
  await copyFile("node_modules/" + path, dest + path.split("/").pop());
