import { readFile, writeFile } from "node:fs/promises";

import { escapeForVue } from "./escape-typedoc.mjs";
import { apiIndexMarkdown, apiMetaDirs, apiPackageDirs } from "../src/lib/api-frameworks.ts";

const descriptions = new Map();
for (const dir of [...apiPackageDirs(), ...apiMetaDirs()]) {
  const pkg = JSON.parse(await readFile(`../${dir}/package.json`, "utf8"));
  descriptions.set(dir, pkg.description ?? null);
}
await writeFile("docs/api/README.md", escapeForVue(apiIndexMarkdown(descriptions)));
