import { describe, it, expect, afterEach } from "vitest";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import {
  TEMPLATE_PATH_ENV,
  RUN_TOKEN_ENV,
  WORKER_DB_ENV,
  isSqliteRun,
  registerDbFileCleanupOnExit,
  sweepExitedWorkerDbFiles,
  sweepRunDbFiles,
  sweepStaleDbFiles,
  unlinkDbFiles,
} from "../../support/sqlite-template.js";

const SIDECARS = ["", "-wal", "-shm"];

async function tmpPath(): Promise<string> {
  const os = await getOsAsync();
  return `${os.tmpdir()}/ar-test-cleanup-${Math.random().toString(36).slice(2)}.sqlite`;
}

describe("registerDbFileCleanupOnExit", () => {
  const added: Array<() => void> = [];

  async function register(base: string): Promise<Array<() => void>> {
    const before = new Set(process.listeners("exit"));
    await registerDbFileCleanupOnExit(base);
    const fresh = process.listeners("exit").filter((fn) => !before.has(fn)) as Array<() => void>;
    added.push(...fresh);
    return fresh;
  }

  afterEach(() => {
    for (const fn of added.splice(0)) process.off("exit", fn);
  });

  it("runs its exit listener to unlink the DB file and its WAL sidecars", async () => {
    const fs = getFs();
    const base = await tmpPath();
    for (const suffix of SIDECARS) fs.writeFileSync(base + suffix, "");

    const [listener] = await register(base);
    expect(listener, "registration must add exactly one exit listener").toBeDefined();
    listener();

    for (const suffix of SIDECARS) expect(await fs.exists(base + suffix)).toBe(false);
  });

  it("registers a path only once per process", async () => {
    const base = await tmpPath();
    expect(await register(base)).toHaveLength(1);
    expect(await register(base)).toHaveLength(0);
  });

  it("tolerates a DB file that was never created", async () => {
    const fs = getFs();
    const base = await tmpPath();
    expect(() => unlinkDbFiles(base)).not.toThrow();
  });
});

describe("sweepRunDbFiles", () => {
  const token = () => `sweep${Math.random().toString(36).slice(2)}`;

  async function seed(name: string): Promise<string> {
    const [fs, os] = [getFs(), await getOsAsync()];
    const target = `${os.tmpdir()}/${name}`;
    fs.writeFileSync(target, "");
    return target;
  }

  it("unlinks every temp DB stamped with the run token, sidecars included", async () => {
    const fs = getFs();
    const run = token();
    const seeded = await Promise.all([
      seed(`ar-test-template-${run}.sqlite`),
      seed(`ar-test-worker-${run}-1.sqlite`),
      seed(`ar-test-worker-${run}-1.sqlite-wal`),
      seed(`ar-test-worker-${run}-1.sqlite-shm`),
      seed(`ar-test-worker-${run}-1_2.sqlite`),
      seed(`ar-test-animals-${run}-2.sqlite`),
    ]);

    await sweepRunDbFiles(run);

    for (const target of seeded) expect(await fs.exists(target), target).toBe(false);
  });

  it("leaves a concurrent run's files alone", async () => {
    const fs = getFs();
    const other = await seed(`ar-test-worker-${token()}-1.sqlite`);
    try {
      await sweepRunDbFiles(token());
      expect(await fs.exists(other)).toBe(true);
    } finally {
      unlinkDbFiles(other);
    }
  });
});

describe("sweepExitedWorkerDbFiles", () => {
  it("unlinks an exited worker's files and leaves a live worker's alone", async () => {
    const fs = getFs();
    const run = `exited${Math.random().toString(36).slice(2)}`;
    const prefix = `${(await getOsAsync()).tmpdir()}/ar-test-worker-${run}`;
    const exited = ["1", "1_2"].flatMap((name) =>
      SIDECARS.map((suffix) => `${prefix}-${2 ** 30}-${name}.sqlite${suffix}`),
    );
    const live = `${prefix}-${Process.ppid}-1.sqlite`;
    for (const target of [...exited, live]) fs.writeFileSync(target, "");
    try {
      await sweepExitedWorkerDbFiles(run);
      for (const target of exited) expect(await fs.exists(target), target).toBe(false);
      expect(await fs.exists(live)).toBe(true);
    } finally {
      unlinkDbFiles(live);
    }
  });

  it("unlinks the files an exited worker left under this process's reused pid", async () => {
    const fs = getFs();
    const run = `reused${Math.random().toString(36).slice(2)}`;
    const base = `${(await getOsAsync()).tmpdir()}/ar-test-worker-${run}-${Process.pid}-1`;
    const orphans = [`${base}.sqlite-wal`, `${base}_2.sqlite`];
    for (const target of orphans) fs.writeFileSync(target, "");
    try {
      await sweepExitedWorkerDbFiles(run);
      for (const target of orphans) expect(await fs.exists(target), target).toBe(false);
    } finally {
      for (const db of [`${base}.sqlite`, `${base}_2.sqlite`]) unlinkDbFiles(db);
    }
  });
});

describe("sweepStaleDbFiles", () => {
  it("keeps a temp DB that a running suite could still be using", async () => {
    const fs = getFs();
    const fresh = `${(await getOsAsync()).tmpdir()}/ar-test-worker-stale${Math.random()
      .toString(36)
      .slice(2)}-1.sqlite`;
    fs.writeFileSync(fresh, "");
    try {
      await sweepStaleDbFiles();
      expect(await fs.exists(fresh)).toBe(true);
    } finally {
      unlinkDbFiles(fresh);
    }
  });
});

describe.skipIf(!isSqliteRun())("sqlite template-clone (Phase 0 probe)", () => {
  it("globalSetup built a template file for this run", async () => {
    const templatePath = process.env[TEMPLATE_PATH_ENV];
    expect(templatePath, "AR_TEST_TEMPLATE_PATH must be set by globalSetup").toBeTruthy();

    const fs = getFs();
    expect(await fs.exists(templatePath!), `template file must exist at ${templatePath}`).toBe(
      true,
    );
  });

  it("this worker has a per-worker clone keyed by its pool slot", async () => {
    const workerDb = process.env[WORKER_DB_ENV];
    expect(workerDb, "AR_TEST_WORKER_DB must be set by test-setup-worker-db").toBeTruthy();

    const fs = getFs();
    expect(await fs.exists(workerDb!), `worker clone must exist at ${workerDb}`).toBe(true);

    const slot = process.env.VITEST_POOL_ID ?? process.env.VITEST_WORKER_ID ?? "1";
    expect(workerDb).toContain(`-${slot}.sqlite`);

    expect(workerDb).not.toBe(process.env[TEMPLATE_PATH_ENV]);
  });

  it("the clone belongs to this process, so an outgoing worker of the slot cannot unlink it", () => {
    expect(process.env[WORKER_DB_ENV]).toContain(`-${Process.pid}-`);
  });

  it("per-run token appears in both template and worker clone paths", () => {
    const runToken = process.env[RUN_TOKEN_ENV];
    expect(runToken, "AR_TEST_RUN_TOKEN must be set by globalSetup").toBeTruthy();

    expect(process.env[TEMPLATE_PATH_ENV]).toContain(runToken);
    expect(process.env[WORKER_DB_ENV]).toContain(runToken);
  });
});
