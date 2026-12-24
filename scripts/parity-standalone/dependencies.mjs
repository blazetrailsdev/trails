import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { installLines } from "./readme.mjs";

const [app, tarballs, root, port] = process.argv.slice(2);
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const files = await readdir(tarballs);
const packed = Object.fromEntries(
  files.map((file) => [
    `@blazetrails/${/^blazetrails-(.*?)-\d+\.\d+\.\d+/.exec(file)[1]}`,
    `file:${path.join(tarballs, file)}`,
  ]),
);
const { devDependencies: tools } = await readJson(path.join(root, "package.json"));
const own = await readJson(path.join(port, "package.json"));
const { dev, runtime } = installLines();
const pick = (names) =>
  Object.fromEntries(
    names.map((name) => {
      const range = packed[name] ?? tools[name];
      if (range === undefined) throw new Error(`no version of ${name} to install`);
      return [name, range];
    }),
  );

const file = path.join(app, "package.json");
const manifest = await readJson(file);
manifest.dependencies = pick([...runtime, ...Object.keys(own.dependencies)]);
manifest.devDependencies = pick([...dev, ...Object.keys(own.devDependencies)]);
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
