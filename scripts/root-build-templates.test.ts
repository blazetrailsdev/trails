import { describe, it, expect } from "vitest";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { IO, STEPS, runCached, runScript, runSteps, startWorker } from "./build-templates.mjs";
import { buildTzinfoData } from "./tzinfo-data.mjs";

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
      for (const name of [
        "build:templates",
        "build:values",
        "build:db",
        "build:schemas",
        "build:certificates",
      ]) {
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

  it("declares the inputs and outputs of every step", () => {
    expect(Object.keys(IO).sort()).toEqual(STEPS.map((step) => step.join(" ")).sort());
  });

  it("reruns only the step whose declared input changed", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "build-templates-"));
    const packages = path.join(dir, "packages");
    const stamps = path.join(dir, "stamps");
    const files: Record<string, string> = {
      "mail/package.json": JSON.stringify({ scripts: { "build:values": "cp a b" } }),
      "mail/lib/values/unicode_tables.dat": "1",
      "mail/dist/values/unicode_tables.dat": "1",
      "mini-mime/package.json": JSON.stringify({ scripts: { "build:db": "cp -R lib/db dist/" } }),
      "mini-mime/lib/db/ext_mime.db": "x",
      "mini-mime/dist/db/ext_mime.db": "x",
      "turbo/package.json": JSON.stringify({
        scripts: { "build:templates": "trails-tsc-views build --views app/views" },
      }),
      "turbo/app/views/a.html.tse": "a",
      "turbo/.trails/views.js": "v",
      "turbo/tsconfig.tsbuildinfo": "1",
      "trails-tsc/package.json": JSON.stringify({
        name: "@blazetrails/trails-tsc",
        dependencies: { "@blazetrails/tse-compiler": "workspace:*" },
        peerDependencies: { "@blazetrails/actionview": "workspace:*" },
      }),
      "actionview/package.json": JSON.stringify({ name: "@blazetrails/actionview" }),
      "actionview/dist/template/handlers/tse.js": "1",
      "trails-tsc/dist/cli.js": "1",
      "tse-compiler/package.json": JSON.stringify({ name: "@blazetrails/tse-compiler" }),
      "tse-compiler/dist/emit-js.js": "1",
    };
    const write = async (rel: string, body: string) => {
      await mkdir(path.dirname(path.join(packages, rel)), { recursive: true });
      await writeFile(path.join(packages, rel), body);
    };
    for (const [rel, body] of Object.entries(files)) await write(rel, body);
    const steps = [
      ["mail", "build:values"],
      ["mini-mime", "build:db"],
      ["turbo", "build:templates"],
    ];
    let ran: string[] = [];
    const build = async () => {
      for (const step of steps)
        await runCached(step, async ([name]) => (ran.push(name), 0), {
          packages,
          stamps,
          log: () => {},
        });
      const result = ran;
      ran = [];
      return result;
    };
    try {
      expect(await build()).toEqual(["mail", "mini-mime", "turbo"]);
      expect(await build()).toEqual([]);
      await write("tse-compiler/dist/emit-js.js", "2");
      expect(await build()).toEqual(["turbo"]);
      await write("actionview/dist/template/handlers/tse.js", "2");
      expect(await build()).toEqual(["turbo"]);
      await write("turbo/tsconfig.tsbuildinfo", "2");
      expect(await build()).toEqual(["turbo"]);
      await rm(path.join(packages, "turbo/.trails"), { recursive: true });
      expect(await build()).toEqual(["turbo"]);
      await write("turbo/.trails/views.js", "v");
      expect(await build()).toEqual(["turbo"]);
      expect(await build()).toEqual([]);
      await write("mini-mime/lib/db/ext_mime.db", "y");
      expect(await build()).toEqual(["mini-mime"]);
      await write("mail/lib/values/unicode_tables.dat", "2");
      expect(await build()).toEqual(["mail"]);
      await write("mail/package.json", JSON.stringify({ scripts: { "build:values": "cp c d" } }));
      expect(await build()).toEqual(["mail"]);
      await rm(path.join(packages, "mini-mime/dist/db"), { recursive: true });
      expect(await build()).toEqual(["mini-mime"]);
      expect(await build()).toEqual(["mini-mime"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("lets one of two builds started together run a step, and outlives a killed one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "build-templates-"));
    const packages = path.join(dir, "packages");
    const cwd = path.join(packages, "mini-mime");
    const io = { inputs: ["lib/db"], outputs: ["dist/db"] };
    await mkdir(path.join(cwd, "lib/db"), { recursive: true });
    await writeFile(path.join(cwd, "lib/db/ext_mime.db"), "x");
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({ scripts: { "build:db": "rm -rf dist && cp -R lib/db dist/" } }),
    );
    const build = (hang = false) =>
      spawn(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
           import { runCached } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, "scripts/build-templates.mjs")).href)};
           const run = async () => {
             await appendFile("runs", "r");
             console.log("running");
             await rm("dist", { recursive: true, force: true });
             if (${hang}) setInterval(() => {}, 1000), await new Promise(() => {});
             await new Promise((resolve) => setTimeout(resolve, 300));
             await mkdir("dist");
             await mkdir("dist/db");
             await writeFile("dist/db/ext_mime.db", "x");
             return 0;
           };
           const options = ${JSON.stringify({ packages, stamps: path.join(dir, "stamps"), io })};
           process.exitCode = await runCached(["mini-mime", "build:db"], run, { ...options, log: () => {} });`,
        ],
        { cwd, stdio: ["ignore", "pipe", "inherit"] },
      );
    try {
      const exits = await Promise.all([build(), build()].map((child) => once(child, "exit")));
      expect(exits.map(([code]) => code)).toEqual([0, 0]);
      expect(await readFile(path.join(cwd, "runs"), "utf8")).toBe("r");

      await writeFile(path.join(cwd, "lib/db/ext_mime.db"), "y");
      const killed = build(true);
      await once(killed.stdout, "data");
      killed.kill("SIGKILL");
      expect((await once(build(), "exit"))[0]).toBe(0);
      expect(await readFile(path.join(cwd, "runs"), "utf8")).toBe("rrr");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("generates the tzinfo data only when it is missing or its inputs changed", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tzinfo-data-"));
    const packages = path.join(dir, "packages");
    const source = path.join(dir, "vendor/tzinfo-data/v1.2026.5/lib/data.rb");
    const out = path.join(packages, "tzinfo/dist/tzinfo-data");
    await mkdir(path.dirname(source), { recursive: true });
    await mkdir(path.join(packages, "tzinfo"), { recursive: true });
    await writeFile(source, "1");
    await writeFile(
      path.join(packages, "tzinfo/package.json"),
      JSON.stringify({ scripts: { "build:data": "generate" } }),
    );
    let code = 0;
    let ran = 0;
    const run = async () => {
      ran++;
      if (code === 0) {
        await mkdir(out, { recursive: true });
        await writeFile(path.join(out, "load-path.js"), await readFile(source, "utf8"));
      }
      return code;
    };
    const build = async () => {
      ran = 0;
      const status = await buildTzinfoData({ packages, stamps: path.join(dir, "stamps"), run });
      return [status, ran];
    };
    try {
      expect(await build()).toEqual([0, 1]);
      expect(await build()).toEqual([0, 0]);
      await writeFile(source, "2");
      expect(await build()).toEqual([0, 1]);
      await rm(out, { recursive: true });
      code = 3;
      expect(await build()).toEqual([3, 1]);
      code = 0;
      expect(await build()).toEqual([0, 1]);
      expect(await build()).toEqual([0, 0]);
    } finally {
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

  it("compiles the views of actiontext's engine root", async () => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const { Engine } = await import("./dist/engine.js");
         const root = Engine.instance().root().toString();
         const { default: content } = await import(
           root + "/.trails/views/action-text/contents/_content.html.tse.js"
         );
         console.log(typeof content);`,
      ],
      { cwd: path.join(REPO_ROOT, "packages/actiontext") },
    );
    expect(stdout.trim().split("\n").at(-1)).toBe("function");
  }, 120_000);
});
