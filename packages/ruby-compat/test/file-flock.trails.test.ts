import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File } from "../lib/file.js";
import { PStore } from "../lib/pstore.js";

const lib = JSON.stringify(new URL("../lib/file.ts", import.meta.url).pathname);
const errno = JSON.stringify(new URL("../lib/errno.ts", import.meta.url).pathname);

function which(program: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    try {
      accessSync(join(dir, program), constants.X_OK);
      return join(dir, program);
    } catch {
      continue;
    }
  }
  return null;
}

const flock = which("flock");
const perl = which("perl");
const probe = openSync(fileURLToPath(import.meta.url), "r");
const lockf =
  spawnSync("/usr/bin/lockf", ["-s", "-t", "0", "3"], {
    stdio: ["ignore", "ignore", "ignore", probe],
  }).status === 0;
closeSync(probe);

const routes: { route: string; program: string | null; missing: boolean }[] = [
  { route: "flock", program: flock, missing: flock === null },
  { route: "perl", program: perl, missing: perl === null },
  { route: "lockf", program: null, missing: !lockf },
  { route: "lock file", program: null, missing: lockf },
];

let dir: string;
let path: string;
let children: ChildProcess[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "trails-flock-"));
  path = join(dir, "counter");
  writeFileSync(path, "");
  children = [];
});

afterEach(async () => {
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    child.kill("SIGKILL");
    await once(child, "exit");
  }
  chmodSync(dir, 0o755);
  rmSync(dir, { recursive: true, force: true });
});

function start(body: string, env: Record<string, string> = {}) {
  const script = `
    import { File } from ${lib};
    import { SystemCallError } from ${errno};
    const f = File.open(${JSON.stringify(path)}, "r");
    ${body}
  `;
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "--no-warnings", "--input-type=module", "-e", script],
    { env: { ...process.env, ...env } },
  );
  children.push(child);
  let out = "";
  let err = "";
  child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
  return { child, out: () => out, err: () => err };
}

async function run(body: string, env?: Record<string, string>): Promise<[string, string]> {
  const { child, out, err } = start(body, env);
  await once(child, "close");
  return [out(), err()];
}

async function hold(operation: string, env?: Record<string, string>): Promise<ChildProcess> {
  const { child, out, err } = start(
    `f.flock(${operation}); console.log("held"); setInterval(() => {}, 1000);`,
    env,
  );
  await expect.poll(() => out() || err(), { timeout: 20_000 }).toBe("held\n");
  return child;
}

async function kill(child: ChildProcess): Promise<void> {
  child.kill("SIGKILL");
  await once(child, "exit");
}

const EXNB = "File.LOCK_EX | File.LOCK_NB";
const SHNB = "File.LOCK_SH | File.LOCK_NB";

for (const { route, program, missing } of routes) {
  describe.skipIf(missing)(`File#flock through ${route}`, { timeout: 60_000 }, () => {
    let env: Record<string, string>;

    beforeEach(() => {
      const bin = join(dir, "bin");
      mkdirSync(bin);
      if (program !== null) symlinkSync(program, join(bin, route));
      env = { PATH: bin };
    });

    it("answers false for a lock that is held, and frees it by LOCK_UN and by close", async () => {
      const [out] = await run(
        `
          const g = File.open(${JSON.stringify(path)}, "r");
          console.log(f.flock(File.LOCK_EX), g.flock(${EXNB}), await g.flockAsync(${EXNB}));
          console.log(f.flock(File.LOCK_UN), g.flock(${EXNB}));
          g.close();
          console.log(await f.flockAsync(${EXNB}), await f.flockAsync(File.LOCK_UN), f.flock(${EXNB}));
          f.close();
        `,
        env,
      );

      expect(out).toBe("0 false false\n0 0\n0 0 0\n");
    });

    it("waits for the lock without blocking the event loop", async () => {
      const [out] = await run(
        `
          const g = File.open(${JSON.stringify(path)}, "r");
          f.flock(File.LOCK_EX);
          let ticks = 0;
          const timer = setInterval(() => ticks++, 10);
          setTimeout(() => (console.log("free"), f.close()), 400);
          console.log(await g.flockAsync(File.LOCK_EX), ticks > 5);
          clearInterval(timer);
          g.close();
        `,
        env,
      );

      expect(out).toBe("free\n0 true\n");
    });

    it.skipIf(route === "lock file")("frees the lock when the holder is killed", async () => {
      const holder = await hold("File.LOCK_EX", env);
      const [held] = await run(`console.log(f.flock(${EXNB}));`, env);
      const waiter = start(`console.log(await f.flockAsync(File.LOCK_EX));`, env);
      await kill(holder);
      await once(waiter.child, "close");

      expect([held, waiter.out()]).toEqual(["false\n", "0\n"]);
      expect(readdirSync(dir).sort()).toEqual(["bin", "counter"]);
    });

    it.skipIf(route === "lockf" || route === "lock file")(
      "shares LOCK_SH between holders, and LOCK_EX waits for both, in a read-only directory",
      async () => {
        chmodSync(path, 0o444);
        chmodSync(dir, 0o555);
        const readers = [await hold("File.LOCK_SH", env), await hold("File.LOCK_SH", env)];
        const waiter = start(`console.log(f.flock(File.LOCK_EX));`, env);
        await kill(readers[0]);
        const [held] = await run(`console.log(f.flock(${EXNB}), f.flock(${SHNB}));`, env);
        expect([held, waiter.out()]).toEqual(["false 0\n", ""]);
        await kill(readers[1]);
        await once(waiter.child, "close");

        expect(waiter.out()).toBe("0\n");
      },
    );

    it("locks a file opened for writing only", async () => {
      const [out] = await run(
        `const w = File.open(${JSON.stringify(path)}, "w"); console.log(w.flock(${EXNB}), w.flock(File.LOCK_UN), f.flock(${EXNB}));`,
        env,
      );

      expect(out).toBe("0 0 0\n");
    });

    it("takes a lock again on a handle that holds one", async () => {
      const [out] = await run(
        `
          console.log(f.flock(File.LOCK_SH), f.flock(${EXNB}), f.flock(File.LOCK_EX));
          console.log(await f.flockAsync(File.LOCK_SH), await f.flockAsync(File.LOCK_EX));
          f.flock(File.LOCK_UN);
          console.log(...(await Promise.all([f.flockAsync(File.LOCK_EX), f.flockAsync(File.LOCK_EX)])));
          f.close();
        `,
        env,
      );

      expect(out).toBe("0 0 0\n0 0\n0 0\n");
    });

    it("raises when the file is closed while it waits", async () => {
      const [out] = await run(
        `
          const g = File.open(${JSON.stringify(path)}, "r");
          f.flock(File.LOCK_EX);
          const waiter = g.flockAsync(File.LOCK_EX).catch((error) => error);
          await new Promise((resolve) => setTimeout(resolve, 300));
          g.close();
          const reused = File.open(${JSON.stringify(path)}, "r");
          const error = await Promise.race([
            waiter,
            new Promise((resolve) => setTimeout(resolve, 5000, { name: "still waiting" }).unref()),
          ]);
          console.log(error.name, error.message);
          f.close();
          console.log(File.open(${JSON.stringify(path)}, "r").flock(${EXNB}), reused.isClosed());
        `,
        env,
      );

      expect(out).toBe("IOError stream closed in another thread\n0 false\n");
    });

    it("warns once where it has no program", async () => {
      const [, err] = await run(
        `for (let i = 0; i < 2; i++) { f.flock(File.LOCK_EX); await f.flockAsync(File.LOCK_UN); }`,
        env,
      );

      expect(err.match(/leaves that file behind/g)?.length ?? 0).toBe(
        route === "lock file" ? 1 : 0,
      );
    });
  });
}

describe("File#flock", { timeout: 60_000 }, () => {
  it.each(["f.flock", "await f.flockAsync"])(
    "raises what the program failed with, from %s",
    async (call) => {
      const bin = join(dir, "bin");
      mkdirSync(bin);
      writeFileSync(
        join(bin, "flock"),
        "#!/bin/sh\n[ \"$LC_ALL\" = C ] && echo 'flock: 3: No locks available' >&2\nexit 1\n",
        {
          mode: 0o755,
        },
      );
      const [out] = await run(
        `try { ${call}(${EXNB}); } catch (error) { console.log(error instanceof SystemCallError, error.code, error.message); }`,
        { PATH: bin, LC_ALL: "de_DE.utf8" },
      );

      expect(out).toBe(`true ENOLCK No locks available @ rb_file_flock - ${path}\n`);
    },
  );

  it("raises EINVAL for an operation flock(2) refuses, and IOError once closed", async () => {
    const f = File.open(path, "r");
    const message = `Invalid argument @ rb_file_flock - ${path}`;
    for (const operation of [
      0,
      File.LOCK_NB,
      File.LOCK_SH | File.LOCK_EX,
      File.LOCK_UN | File.LOCK_SH,
    ]) {
      expect(() => f.flock(operation)).toThrow(message);
      await expect(f.flockAsync(operation)).rejects.toThrow(message);
    }
    expect(f.flock(File.LOCK_UN | File.LOCK_NB)).toBe(0);
    f.close();

    expect(() => f.flock(File.LOCK_EX)).toThrow("closed stream");
    await expect(f.flockAsync(File.LOCK_EX)).rejects.toThrow("closed stream");
  });

  it("does not break the lock of a holder that has been held for a while", async () => {
    await hold("File.LOCK_EX");
    const waiter = start(`f.flock(File.LOCK_EX); console.log("taken");`);
    await new Promise((resolve) => setTimeout(resolve, 3000));

    expect(waiter.out()).toBe("");
  });

  it.skipIf(flock === null && perl === null)(
    "lets PStore read a store in a read-only directory",
    async () => {
      const store = await PStore.new(join(dir, "store"));
      await store.transaction(async () => void store.set("a", 1));
      chmodSync(dir, 0o555);

      expect(await store.transaction(true, async () => store.get("a"))).toBe(1);
      expect(File.isExist(join(dir, "store.lock"))).toBe(false);
    },
  );
});
