# Licences

The compiled web build includes an English recognition model and a WebAssembly OCR engine. The Gemma launcher fetches the inference runtime and model separately. See the [Gemma 4 E4B model card](https://huggingface.co/google/gemma-4-E4B-it), [Unsloth quantization](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF) and [llama.cpp licence](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE).

| Component | Used for | Licence |
|---|---|---|
| AndroidX Core, Activity, WebKit and Browser | Android shell, alarms and links | [Apache-2.0](https://android.googlesource.com/platform/frameworks/support/+/androidx-main/LICENSE.txt) |
| Kotlin standard library | Android runtime | [Apache-2.0](https://github.com/JetBrains/kotlin/blob/master/license/LICENSE.txt) |
| Gradle wrapper and Android Gradle Plugin | Android build | [Apache-2.0](https://github.com/gradle/gradle/blob/master/LICENSE) |
| JUnit 4 | Android JVM tests | Eclipse Public License 1.0 |
| FastAPI | Backend API | MIT |
| Uvicorn | ASGI server | BSD-3-Clause |
| SQLAlchemy | Database access | MIT |
| psycopg 3 | PostgreSQL driver | LGPL-3.0 |
| Pydantic | Input validation | MIT |
| tzdata | Time-zone data | Apache-2.0 |
| pytest, HTTPX | Tests | MIT, BSD-3-Clause |
| React, React DOM | Frontend | MIT |
| Vite, @vitejs/plugin-react | Frontend build | MIT |
| TypeScript | Frontend language | Apache-2.0 |
| node-qrcode (`qrcode`) | QR codes for attendance | MIT |
| PostgreSQL 16 (Docker image) | Database | PostgreSQL Licence |
| nginx (Docker image) | Serves the frontend | BSD-2-Clause |
| Tesseract.js, Tesseract.js Core | Local OCR | Apache-2.0 |
| @tesseract.js-data/eng | English recognition data | MIT packaging, Apache-2.0 Tesseract data |
| DM Sans and Manrope via Fontsource | Typefaces | SIL Open Font License 1.1 |
| Lucide React | Interface icons | ISC and MIT |
| Playwright | Browser checks | Apache-2.0 |

See [dependency notices](docs/THIRD-PARTY.txt) and the [English model source](https://github.com/tesseract-ocr/tessdata_fast). Check licence terms before adding any optional model. The GATE ECE OriginPack and interview skill catalogue come from the supplied OriginStudy project. External course and job links belong to their respective providers. The browser test tone is synthetic.
