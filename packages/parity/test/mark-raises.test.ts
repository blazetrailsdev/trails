import { execFile } from "child_process";
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { counters, isReceipted, main, raises } from "../lib/mark-raises.js";

const SURFACE = "packages/a/parity/extra-surface-mark.json";
const UNREVIEWED = "packages/a/parity/call-mismatches-unreviewed/a/x/y.json";

describe("counters", () => {
  it("names each counter by its path, and counts a list by its rows", () => {
    const mark = { story: "s", edges: ["a", "b"], pkg: { total: 2, byFile: { "x/y.ts": 1 } } };
    expect(Object.fromEntries(counters(mark))).toEqual({
      edges: 2,
      "pkg.total": 2,
      "pkg.byFile.x/y.ts": 1,
    });
  });
});

describe("raises", () => {
  it("flags only a counter above its base value", () => {
    const base = { a: { novel: 1, total: 6 }, gone: 3 };
    expect(raises(SURFACE, base, { a: { novel: 2, total: 5 }, added: 9 })).toEqual([
      { register: SURFACE, key: "a.novel", base: 1, current: 2 },
    ]);
  });
});

describe("isReceipted", () => {
  const raise = { register: SURFACE, key: "a.total", base: 0, current: 4 };

  it("takes the exact register, key and value, with a reason", () => {
    expect(isReceipted(raise, `fix\n\nRaises-mark: ${SURFACE} a.total 4 never measured`)).toBe(
      true,
    );
    for (const message of [
      `Raises-mark: ${SURFACE} a.total 4 `,
      `Raises-mark: ${SURFACE} a.total 3 never measured`,
      `Raises-mark: ${SURFACE} a.novel 4 never measured`,
      `Raises-mark: ${UNREVIEWED} a.total 4 never measured`,
    ])
      expect(isReceipted(raise, message), message).toBe(false);
  });
});

describe("main", () => {
  let root: string;

  const git = (...args: string[]) =>
    promisify(execFile)(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: root },
    );
  const write = async (file: string, value: unknown) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), JSON.stringify(value));
  };
  const commit = async (message: string) => {
    await git("add", ".");
    await git("commit", "-q", "--allow-empty", "-m", message);
  };
  const gate = () => main(["--base", "main"], root);

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "mark-raises-"));
    await git("init", "-q", "-b", "main");
    await write(SURFACE, { a: { novel: 1, total: 6 }, b: { novel: 2 } });
    await write(UNREVIEWED, { max: 2 });
    await write("packages/a/test/fixtures/parity/x-mark.json", { a: 1 });
    await commit("base");
    await git("checkout", "-q", "-b", "change");
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("names the register, the key and both values of each raise", async () => {
    await write(SURFACE, { a: { novel: 1, total: 9 }, b: { novel: 2 } });
    await expect(gate()).rejects.toThrow(`${SURFACE} a.total: 6 → 9`);
    await write(UNREVIEWED, { max: 3 });
    await commit("raise both");
    await expect(gate()).rejects.toThrow(`${UNREVIEWED} max: 2 → 3`);
  });

  it("passes a lowered counter, a new key or register, and a removed one", async () => {
    await write(SURFACE, { a: { novel: 0, total: 6 }, c: { novel: 7 } });
    await write("packages/c/parity/arm-throw-mark.json", { c: { total: 5 } });
    await rm(path.join(root, UNREVIEWED));
    await commit("tighten");
    await expect(gate()).resolves.toContain("mark gate: OK (1 register(s) changed");
  });

  it("reads no fixture's mark", async () => {
    await write("packages/a/test/fixtures/parity/x-mark.json", { a: 2 });
    await expect(gate()).resolves.toContain("OK");
  });

  it("takes a receipt from this branch's commits, for that value alone", async () => {
    await write(SURFACE, { a: { novel: 1, total: 9 }, b: { novel: 2 } });
    await commit(`seed\n\nRaises-mark: ${SURFACE} a.total 9 the 6 was never measured`);
    await expect(gate()).resolves.toContain(`receipted: ${SURFACE} a.total: 6 → 9`);
    await write(SURFACE, { a: { novel: 1, total: 10 }, b: { novel: 2 } });
    await expect(gate()).rejects.toThrow("a.total: 6 → 10");
  });

  it("leaves no receipt standing once the branch has merged", async () => {
    await write(SURFACE, { a: { novel: 1, total: 9 }, b: { novel: 2 } });
    await commit(`seed\n\nRaises-mark: ${SURFACE} a.total 9 the 6 was never measured`);
    await git("branch", "-f", "main", "change");
    await write(SURFACE, { a: { novel: 1, total: 8 }, b: { novel: 2 } });
    await commit("tighten");
    await git("branch", "-f", "main", "change");
    await write(SURFACE, { a: { novel: 1, total: 9 }, b: { novel: 2 } });
    await expect(gate()).rejects.toThrow("a.total: 8 → 9");
  });
});
