import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoImportsOutsideTypeTests, REPO_ROOT, VIRTUALIZED } from "./type-tests.js";

const TRAILS_TSC = path.join(REPO_ROOT, "packages/activerecord-cli/bin/trails-tsc.js");
const TSCONFIG = "tsconfig.type-tests.tmp.json";

/** `trails-tsc`'s output over the files of `dir`, a `db/schema.ts` there passed as `--schema`; empty when clean. */
export async function check(dir: string): Promise<string> {
  const tsconfig = path.join(dir, TSCONFIG);
  const config = {
    extends: path.relative(dir, path.join(REPO_ROOT, "tsconfig.dx-tests.json")),
    include: ["**/*.ts", ".trails/autoload/*/constants.generated.d.ts"],
    exclude: [],
  };
  fs.writeFileSync(tsconfig, JSON.stringify(config));
  try {
    const schema = fs.existsSync(path.join(dir, "db/schema.ts"))
      ? ["--schema", "db/schema.ts"]
      : [];
    const child = spawn(process.execPath, [TRAILS_TSC, "-p", tsconfig, ...schema], { cwd: dir });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    return code === 0 ? "" : output || `trails-tsc exited ${code}`;
  } finally {
    fs.rmSync(tsconfig, { force: true });
  }
}

async function main(): Promise<void> {
  assertNoImportsOutsideTypeTests();
  const dirs = fs.globSync(`packages/*/dx-tests/${VIRTUALIZED}`, { cwd: REPO_ROOT }).sort();
  const queue = [...dirs];
  const work = async (): Promise<void> => {
    for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
      const output = await check(path.join(REPO_ROOT, dir));
      if (output === "") continue;
      console.error(`${dir}:\n${output}`);
      process.exitCode = 1;
    }
  };
  await Promise.all(Array.from({ length: Math.min(os.availableParallelism(), 4) }, work));
  console.log(`checked ${dirs.length} packages with trails-tsc`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
