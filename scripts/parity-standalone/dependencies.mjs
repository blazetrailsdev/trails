/**
 * Adds the packed `@blazetrails/*` tarballs and the tools a consumer brings to
 * the copied port's `package.json`. pnpm's strict `node_modules` then hides
 * whatever a packed manifest does not declare.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [app, tarballs, root] = process.argv.slice(2);
const files = await readdir(tarballs);
const packed = Object.fromEntries(
  files.map((file) => [
    `@blazetrails/${/^blazetrails-(.*?)-\d+\.\d+\.\d+/.exec(file)[1]}`,
    `file:${path.join(tarballs, file)}`,
  ]),
);
const { devDependencies: tools } = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
const pick = (from, names) => Object.fromEntries(names.map((name) => [name, from[name]]));

const file = path.join(app, "package.json");
const manifest = JSON.parse(await readFile(file, "utf8"));
manifest.dependencies = pick(packed, ["@blazetrails/ruby-compat"]);
manifest.devDependencies = {
  ...pick(packed, ["@blazetrails/parity", "@blazetrails/vitest-matchers"]),
  ...pick(tools, "eslint lint-staged prettier tsx typescript typescript-eslint vitest".split(" ")),
};
await writeFile(file, JSON.stringify(manifest, null, 2) + "\n");
const overrides = Object.entries(packed).map(([name, tarball]) => `  "${name}": "${tarball}"`);
await writeFile(
  path.join(app, "pnpm-workspace.yaml"),
  [
    "overrides:",
    ...overrides,
    "allowBuilds:",
    "  better-sqlite3: false",
    "  esbuild: false",
    "",
  ].join("\n"),
);
