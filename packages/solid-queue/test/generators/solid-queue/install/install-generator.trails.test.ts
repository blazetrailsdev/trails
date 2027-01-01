import { spawn } from "node:child_process";
import fs from "node:fs";
import net, { type AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppGenerator } from "@blazetrails/trailties/generators";
import { InstallGenerator } from "../../../../lib/generators/solid-queue/install/install-generator.js";

const packageDir = path.resolve(import.meta.dirname, "../../../..");

function run(app: string, args: string[]) {
  const child = spawn(globalThis.process.execPath, args, {
    cwd: app,
    env: { PATH: "", NODE_ENV: "test", TRAILS_ENV: "test" },
  });
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  let errors = "";
  child.stderr.on("data", (data) => {
    output += data;
    errors += data;
  });
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve));
  return { child, exited, output: () => output, errors: () => errors };
}

describe("SolidQueue::InstallGeneratorTest", () => {
  let root: string;
  let app: string;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(packageDir, "../trailties/tmp-solid-queue-"));
    await new AppGenerator(
      ["my-app"],
      { database: "sqlite", skipSolid: true, skipInstall: true },
      { destinationRoot: root },
    ).invokeAll();
    app = path.join(root, "my-app");
    await InstallGenerator.start([], { destinationRoot: app });
    fs.mkdirSync(path.join(app, "node_modules/@blazetrails"), { recursive: true });
    fs.symlinkSync(packageDir, path.join(app, "node_modules/@blazetrails/solid-queue"));
    fs.writeFileSync(
      path.join(app, "config/database.ts"),
      `const queue = { adapter: "sqlite3", database: "storage/queue.sqlite3", timeout: 5000 };
export default { test: { primary: queue, queue } };
`,
    );
    fs.appendFileSync(
      path.join(app, "config/application.ts"),
      `import { Engine } from "@blazetrails/solid-queue/engine";
Engine.config.solidQueue.connectsTo = { database: { writing: ":queue" } };
`,
    );
    fs.writeFileSync(
      path.join(app, "app/jobs/limited-job.ts"),
      `import { Base } from "@blazetrails/activejob";
export class LimitedJob extends Base {
  static {
    this.limitsConcurrency({ key: "limited" });
  }
}
`,
    );
    fs.writeFileSync(
      path.join(app, "load-schema.ts"),
      `import "./config/environment.ts";
await import("./db/queue_schema.ts");
`,
    );
    const schema = run(app, ["load-schema.ts"]);
    expect(await schema.exited).toBe(0);
  }, 60_000);

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("copies the install templates", () => {
    for (const file of [
      "config/queue.yml",
      "config/recurring.yml",
      "db/queue_schema.ts",
      "lib/tasks/clear-solid-queue-finished-jobs.ts",
      "bin/jobs",
    ]) {
      expect(fs.existsSync(path.join(app, file))).toBe(true);
    }
    expect(fs.statSync(path.join(app, "bin/jobs")).mode & 0o111).not.toBe(0);
    const binJobs = fs.readFileSync(path.join(app, "bin/jobs"), "utf8");
    expect(binJobs).toContain("await Cli.start(rbArgv());");
    expect(binJobs).not.toContain("app/jobs");
  });

  it("configures the adapter and database in production", () => {
    const production = fs.readFileSync(path.join(app, "config/environments/production.ts"), "utf8");
    expect(production).toContain('  this.config.activeJob.queueAdapter = "solid_queue";\n');
    expect(production).toContain("this.config.solidQueue.connectsTo = {");
    expect(production).not.toContain("resque");
  });

  it("bin/jobs loads job classes after the boot and forwards its arguments", async () => {
    fs.writeFileSync(
      path.join(app, "queues.ts"),
      `import "./config/environment.ts";
const { Process } = await import("@blazetrails/solid-queue");
const workers = await Process.where({ kind: "Worker" }).toArray();
console.log(workers.map((worker) => worker.metadata.get("queues")).join());
await new Promise((resolve) => setTimeout(resolve, 0));
process.exit(0);
`,
    );
    fs.writeFileSync(
      path.join(app, "config/forwarded.yml"),
      `test:
  workers:
    - queues: forwarded
`,
    );
    fs.writeFileSync(
      path.join(app, "recurring.ts"),
      `import "./config/environment.ts";
import { ConfigurationFile } from "@blazetrails/activesupport/configuration-file";
const { Job, RecurringJob } = await import("@blazetrails/solid-queue");
const finishedAt = Temporal.Now.instant().subtract({ hours: 48 });
await Job.create({ queue_name: "default", class_name: "Gone", finished_at: finishedAt });
const before = await Job.count();
const production = ConfigurationFile.parse("config/recurring.yml").get("production");
const task = production.get("clear_solid_queue_finished_jobs");
await new RecurringJob().perform(task.get("command"));
console.log([before, await Job.count(), task.get("schedule")].join());
process.exit(0);
`,
    );
    const recurring = run(app, ["recurring.ts"]);
    await recurring.exited;
    expect(recurring.output().trim()).toBe("1,0,every hour at minute 12");

    const cleanup = path.join(app, "lib/tasks/clear-solid-queue-finished-jobs");
    const source = fs.readFileSync(`${cleanup}.ts`, "utf8");
    fs.writeFileSync(`${cleanup}.js`, source.replace("(): Promise<void>", "()"));
    fs.rmSync(`${cleanup}.ts`);
    const compiled = run(app, ["recurring.ts"]);
    await compiled.exited;
    expect(compiled.output().trim()).toBe("1,0,every hour at minute 12");

    const jobs = run(app, ["bin/jobs", "-c", "config/forwarded.yml"]);
    let queues = "";
    let failedProbe = "";
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline && jobs.child.exitCode == null && !queues) {
      const query = run(app, ["queues.ts"]);
      if ((await query.exited) === 0) queues = query.output().trim();
      else failedProbe = query.output();
    }
    const exitCode = jobs.child.exitCode;
    jobs.child.kill("SIGTERM");
    await jobs.exited;

    expect(jobs.output()).not.toContain("limitsConcurrency is not a function");
    expect(exitCode, jobs.output()).toBeNull();
    expect(queues, failedProbe).toBe("forwarded");
  }, 60_000);

  it("bin/jobs exits once its supervisor has shut down with a connection open", async () => {
    const server = net.createServer().listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const connected = new Promise<net.Socket>((resolve) => server.once("connection", resolve));
    const environment = path.join(app, "config/environment.ts");
    const source = fs.readFileSync(environment, "utf8");
    fs.appendFileSync(
      environment,
      `const { connect } = await import("node:net");
connect(${(server.address() as AddressInfo).port}, "127.0.0.1");
const { SolidQueue } = await import("@blazetrails/solid-queue");
SolidQueue.onWorkerStart(() => console.log("worker started"));
`,
    );
    const jobs = run(app, ["bin/jobs", "--skip-recurring"]);
    try {
      await expect.poll(jobs.output, { timeout: 30_000 }).toContain("worker started");
      const socket = await connected;
      expect(socket.destroyed).toBe(false);
      jobs.child.kill("SIGTERM");
      const status = await Promise.race([
        jobs.exited,
        new Promise((resolve) => setTimeout(resolve, 15_000, "still running")),
      ]);
      expect(status, jobs.output()).toBe(0);
    } finally {
      jobs.child.kill("SIGKILL");
      await jobs.exited;
      server.close();
      fs.writeFileSync(environment, source);
    }
  }, 60_000);

  describe("with a connection open", () => {
    let server: net.Server;
    let environment: string;
    let source: string;

    beforeAll(async () => {
      server = net.createServer().listen(0, "127.0.0.1");
      await new Promise((resolve) => server.once("listening", resolve));
      environment = path.join(app, "config/environment.ts");
      source = fs.readFileSync(environment, "utf8");
      fs.appendFileSync(
        environment,
        `const { connect } = await import("node:net");
await new Promise((resolve) => connect(${(server.address() as AddressInfo).port}, "127.0.0.1", resolve));
`,
      );
      fs.writeFileSync(
        path.join(app, "config/invalid.yml"),
        "test:\n  broken:\n    class: NoSuchJob\n    schedule: nonsense\n",
      );
    });

    afterAll(() => {
      server.close();
      fs.writeFileSync(environment, source);
    });

    async function status(jobs: ReturnType<typeof run>): Promise<unknown> {
      const status = await Promise.race([
        jobs.exited,
        new Promise((resolve) => setTimeout(resolve, 20_000, "still running")),
      ]);
      jobs.child.kill("SIGKILL");
      return status;
    }

    it.each([
      ["check", ["check", "--skip-recurring"], "Solid Queue configuration is valid."],
      ["help", ["help"], "Commands:"],
    ])(
      "bin/jobs %s exits 0",
      async (_, args, printed) => {
        const jobs = run(app, ["bin/jobs", ...args]);

        expect(await status(jobs), jobs.output()).toBe(0);
        expect(jobs.output()).toContain(printed);
      },
      60_000,
    );

    it("bin/jobs check exits 1 on an invalid configuration, printing only its errors", async () => {
      const jobs = run(app, [
        "bin/jobs",
        "check",
        "--recurring_schedule_file",
        "config/invalid.yml",
      ]);

      expect(await status(jobs), jobs.output()).toBe(1);
      expect(jobs.errors()).toMatch(/^Solid Queue configuration is invalid/);
      expect(jobs.errors()).not.toMatch(/SystemExit|^\s+at /m);
    }, 60_000);
  });
});
