import { mkdir, readFile, writeFile } from "node:fs/promises";

import { escapeForVue } from "./escape-typedoc.mjs";
import { apiIndexMarkdown, apiMetaDirs, apiPackageDirs } from "../src/lib/api-frameworks.ts";

const descriptions = new Map();
for (const dir of [...apiPackageDirs(), ...apiMetaDirs()]) {
  const pkg = JSON.parse(await readFile(`../${dir}/package.json`, "utf8"));
  descriptions.set(dir, pkg.description ?? null);
}
await writeFile("docs/api/README.md", escapeForVue(apiIndexMarkdown(descriptions)));
for (const dir of apiMetaDirs()) {
  await mkdir(`docs/api/@blazetrails/${dir}`, { recursive: true });
  const description = descriptions.get(dir);
  await writeFile(
    `docs/api/@blazetrails/${dir}/README.md`,
    escapeForVue(`# @blazetrails/${dir}\n\n${description ?? ""}\n`),
  );
}
