import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const text = await readFile(new URL("../../packages/parity/README.md", import.meta.url), "utf8");

function lines(pattern, count, what) {
  const found = [...text.matchAll(pattern)].map((match) => match.slice(1));
  if (found.length !== count)
    throw new Error(`packages/parity/README.md names ${found.length} ${what}, not ${count}`);
  return found;
}

export function installLines() {
  const [[dev], [runtime]] = lines(/^pnpm add (?:-D )?(.+)$/gm, 2, "install lines");
  return { dev: dev.split(" "), runtime: runtime.split(" ") };
}

const [command, dir] = process.argv.slice(2);
if (command === "hooks") {
  for (const [name, line] of lines(/^`([\w-]+)`:\n\n```sh\n(.+)\n```$/gm, 4, "hooks"))
    await writeFile(path.join(dir, name), `#!/bin/sh\n${line}\n`, { mode: 0o755 });
} else if (command === "gates") {
  const steps = lines(/^- run: pnpm exec parity (.+)$/gm, 7, "parity CI steps").flat();
  console.log(steps.filter((step) => !["vendor:fetch", "comparison"].includes(step)).join("\n"));
}
