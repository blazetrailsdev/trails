import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { ARGV, exit, stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";

import parityConfig from "../../parity.config.js";
import { SOURCES } from "../../vendor/sources.js";
import { sourceRoot } from "@blazetrails/parity/vendored";
import { papers, type PapersConfig } from "./papers.js";

const root = getPath().resolve(import.meta.dirname, "../..");
const read = async (name: string) =>
  JSON.parse(await getFs().readFile(getPath().join(import.meta.dirname, name), "utf-8"));

const dirOf = new Map(parityConfig.packages.map((p) => [p.name, p.tsRoot.split("/")[1]]));
const sourceDirs = new Map<string, string[]>(
  SOURCES.map((s) => [s.name, s.packages.flatMap((p) => dirOf.get(p.name) ?? [])]),
);

const { problems, writes } = await papers({
  root,
  sources: SOURCES,
  sourceRoot,
  sourceDirs,
  config: (await read("papers.json")) as PapersConfig,
  exceptions: await read("license-exceptions.json"),
});

if (ARGV.includes("--write")) {
  for (const [path, text] of writes) await getFs().writeFile!(path, text);
  const remaining = problems.filter((p) => / is not on the allowlist|license exception /.test(p));
  for (const p of remaining) stderr.write(`${p}\n`);
  stdout.write(`papers: wrote ${writes.size} file(s)\n`);
  exit(remaining.length === 0 ? 0 : 1);
}
for (const p of problems) stderr.write(`${p}\n`);
if (problems.length > 0) stderr.write("papers: run `pnpm papers --write`\n");
exit(problems.length === 0 ? 0 : 1);
