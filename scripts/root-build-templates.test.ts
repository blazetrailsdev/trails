import { describe, it, expect } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { STEPS, runScript, runSteps, startWorker } from "./build-templates.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("root build", () => {
  it("runs every package's build:templates", async () => {
    const root = JSON.parse(await readFile(path.join(REPO_ROOT, "package.json"), "utf8"));
    expect(root.scripts.build).toContain("tsc --build && node scripts/build-templates.mjs");
    const scripts: Record<string, string> = {};
    for (const dir of await readdir(path.join(REPO_ROOT, "packages"))) {
      let manifest: { scripts?: Record<string, string> };
      try {
        manifest = JSON.parse(
          await readFile(path.join(REPO_ROOT, "packages", dir, "package.json"), "utf8"),
        );
      } catch {
        continue;
      }
      for (const name of ["build:templates", "build:values", "build:db"]) {
        const script = manifest.scripts?.[name];
        if (script != null) scripts[`${dir} ${name}`] = script;
      }
    }
    expect(STEPS.map((step) => step.join(" ")).sort()).toEqual(Object.keys(scripts).sort());
    for (const [step, script] of Object.entries(scripts)) {
      for (const command of script.split(" && ")) {
        expect(command.split('"').length % 2, `${step}: ${command}`).toBe(1);
        if (command.includes("trails-tsc-views"))
          expect(command, step).toMatch(/^trails-tsc-views [\w./ -]+$/);
      }
    }
  });

  it("stops a script at its first failing command", async () => {
    const ran: string[] = [];
    const sh = async (command: string) => (ran.push(command), command === "false" ? 3 : 0);
    const views = async (argv: string[]) => (ran.push(argv.join(",")), 0);
    expect(await runScript("cp a b && trails-tsc-views build --in-place", sh, views)).toBe(0);
    expect(await runScript("false && trails-tsc-views build", sh, views)).toBe(3);
    expect(ran).toEqual(["cp a b", "build,--in-place", "false"]);
  });

  it("runs every step and names the ones that failed", async () => {
    const ran: string[] = [];
    const worker = {
      run: async ([name]: string[]) => (ran.push(name), name === "b" ? 1 : 0),
    };
    const steps = ["a", "b", "c"].map((name) => [name, "build:templates"]);
    expect(await runSteps(steps, [worker, worker], () => {})).toEqual(["b build:templates"]);
    expect(ran.sort()).toEqual(["a", "b", "c"]);
  });

  it("fails only the step whose worker died", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "build-templates-"));
    const file = path.join(dir, "worker.mjs");
    await writeFile(
      file,
      'process.on("message", ([name]) => (name === "b" ? process.exit(9) : process.send(0)));',
    );
    const worker = startWorker(file);
    try {
      const steps = ["a", "b", "c", "d"].map((name) => [name, "build:templates"]);
      expect(await runSteps(steps, [worker], () => {})).toEqual(["b build:templates"]);
    } finally {
      worker.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("renders the DebugExceptions routing-error page from the built dist", async () => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import("./dist/index.js");
         const { DebugExceptions } = await import("./dist/action-dispatch/middleware/debug-exceptions.js");
         const app = new DebugExceptions(async () => [404, { "x-cascade": "pass" }, []]);
         const [status, , body] = await app.call({
           REQUEST_METHOD: "GET",
           PATH_INFO: "/nope",
           "action_dispatch.show_detailed_exceptions": true,
           "action_dispatch.show_exceptions": "all",
           "action_dispatch.logger": null,
         });
         console.log(status, [...body].join("").includes("Routing Error"));`,
      ],
      { cwd: path.join(REPO_ROOT, "packages/actionpack") },
    );
    expect(stdout.trim().split("\n").at(-1)).toBe("404 true");
  }, 120_000);
});
