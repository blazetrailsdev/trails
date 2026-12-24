import { spawn } from "child_process";
import { mkdir } from "fs/promises";
import { DatabaseSync } from "node:sqlite";
import { join } from "path";

const ROOT = decodeURIComponent(new URL("../../../../../", import.meta.url).pathname);

function run(script: string, root: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, script)], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => output.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `${script} failed, so no isolated test ran (ISOLATION_DIST=0 runs them on source):\n` +
              Buffer.concat(output).toString(),
          ),
        );
    });
  });
}

async function lockDist(root: string): Promise<DatabaseSync> {
  const cache = join(root, "node_modules/.cache");
  await mkdir(cache, { recursive: true });
  const lock = new DatabaseSync(join(cache, "build-dist-lock.sqlite3"), { timeout: 0 });
  for (;;) {
    try {
      lock.exec("BEGIN EXCLUSIVE");
      return lock;
    } catch (error) {
      if ((error as { errcode?: number }).errcode !== 5) {
        lock.close();
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

export async function buildDist(root = ROOT): Promise<void> {
  const lock = await lockDist(root);
  try {
    await run("scripts/typecheck.mjs", root);
    await run("scripts/build-templates.mjs", root);
  } finally {
    lock.close();
  }
}

export default async function setup(project: {
  onTestsRerun(callback: () => Promise<void>): void;
}): Promise<void> {
  await buildDist();
  project.onTestsRerun(() => buildDist());
}
