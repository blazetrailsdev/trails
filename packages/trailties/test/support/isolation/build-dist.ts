import { spawn } from "child_process";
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

export async function buildDist(root = ROOT): Promise<void> {
  await run("scripts/typecheck.mjs", root);
  await run("scripts/build-templates.mjs", root);
}

export default async function setup(project: {
  onTestsRerun(callback: () => Promise<void>): void;
}): Promise<void> {
  await buildDist();
  project.onTestsRerun(() => buildDist());
}
