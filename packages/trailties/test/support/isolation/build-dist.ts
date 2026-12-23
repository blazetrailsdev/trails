import { spawn } from "child_process";

const ROOT = new URL("../../../../../", import.meta.url);

function run(script: string, cwd: string): Promise<void> {
  const file = decodeURIComponent(new URL(script, ROOT).pathname);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file], { cwd, stdio: ["ignore", "pipe", "pipe"] });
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

export async function buildDist(cwd = decodeURIComponent(ROOT.pathname)): Promise<void> {
  await run("scripts/typecheck.mjs", cwd);
  await run("scripts/build-templates.mjs", cwd);
}

export default async function setup(project: {
  onTestsRerun(callback: () => Promise<void>): void;
}): Promise<void> {
  await buildDist();
  project.onTestsRerun(() => buildDist());
}
