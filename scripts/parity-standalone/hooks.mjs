import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const [readme, dir] = process.argv.slice(2);
const text = await readFile(readme, "utf8");
const hooks = [...text.matchAll(/^`([\w-]+)`:\n\n```sh\n(.+)\n```$/gm)];
if (hooks.length !== 4) throw new Error(`${readme} names ${hooks.length} hooks, not 4`);
for (const [, name, line] of hooks)
  await writeFile(path.join(dir, name), `#!/bin/sh\n${line}\n`, { mode: 0o755 });
