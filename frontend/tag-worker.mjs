import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const hash = createHash("sha256");
for (const path of ["index.html", "revision.html"]) hash.update(await readFile("dist/" + path));
const sw = await readFile("dist/sw.js", "utf8");
await writeFile("dist/sw.js", sw.replace("BUILD_ID", hash.digest("hex").slice(0, 16)));
