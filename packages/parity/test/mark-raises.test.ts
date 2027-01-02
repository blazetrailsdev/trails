import { execFile } from "child_process";
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { counters, isReceipted, main, raises } from "../lib/mark-raises.js";

const SURFACE = "packages/a/parity/extra-surface-mark.json";
const PREDICATES = "packages/a/parity/predicate-kind-mark.json";
const THROWS = "packages/a/parity/arm-throw-mark.json";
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

describe("raises, for a list of pending names", () => {
  const PENDING = "parity/type-tests-pending.json";

  it("flags a name added to a list the base holds, even where another left", () => {
    const raise = { register: PENDING, key: "c", base: 0, current: 1 };
    expect(raises(PENDING, ["a", "b"], ["b", "c"])).toEqual([raise]);
    expect(raises(PENDING, ["a", "b"], ["b"])).toEqual([]);
  });

  it("seeds a list the base lacks", () => {
    expect(raises(PENDING, {}, ["a"])).toEqual([]);
  });
});

describe("raises, for a key the base lacks", () => {
  it("flags a row where the gate holds a package with none at 0", () => {
    const raise = { register: PREDICATES, key: "b", base: 0, current: 5 };
    expect(raises(PREDICATES, { a: 1 }, { a: 1, b: 5, c: 0 })).toEqual([raise]);
    expect(raises(PREDICATES, { gone: 9 }, { b: 5 })).toEqual([raise]);
    expect(raises(PREDICATES, {}, { b: 5 })).toEqual([raise]);
    expect(raises(UNREVIEWED, {}, { max: 1 })).toEqual([
      { register: UNREVIEWED, key: "max", base: 0, current: 1 },
    ]);
  });

  it("counts the first arity mark of a package as a raise from zero", () => {
    for (const gate of ["arity", "optional-call"]) {
      const register = `packages/a/parity/${gate}-mark.json`;
      expect(raises(register, {}, { a: { total: 2, byFile: { "x.rb": 2 } } })).toEqual([
        { register, key: "a.total", base: 0, current: 2 },
      ]);
    }
  });

  const base = { a: { total: 5, byFile: { "x.rb": 3, "y.rb": 2 } } };
  const added = (key: string, current: number) => ({ register: THROWS, key, base: 0, current });

  it("flags a file's row in a package the register holds, unless the file moved", () => {
    const stays = { "x.rb": 3, "y.rb": 2 };
    expect(raises(THROWS, base, { a: { total: 5, byFile: { ...stays, "z.rb": 1 } } })).toEqual([
      added("a.byFile.z.rb", 1),
    ]);
    expect(raises(THROWS, base, { a: { total: 5, byFile: { "new.rb": 3, "y.rb": 2 } } })).toEqual(
      [],
    );
    expect(raises(THROWS, base, { a: { total: 5, byFile: { "x.rb": 3, "new.rb": 1 } } })).toEqual(
      [],
    );
    expect(raises(THROWS, base, { a: { total: 5, byFile: { "x.rb": 3, "new.rb": 3 } } })).toEqual([
      added("a.byFile.new.rb", 3),
    ]);
  });

  it("lets a file that left stand for one new file alone, of its own package", () => {
    const split = { a: { total: 5, byFile: { "y.rb": 2, "p.rb": 2, "q.rb": 1 } } };
    expect(raises(THROWS, base, split)).toEqual([added("a.byFile.q.rb", 1)]);
    const two = { ...base, b: { total: 1, byFile: {} } };
    const crossed = {
      a: { total: 2, byFile: { "y.rb": 2 } },
      b: { total: 1, byFile: { "x.rb": 1 } },
    };
    expect(raises(THROWS, two, crossed)).toEqual([added("b.byFile.x.rb", 1)]);
  });

  it("passes a package enrolled where the gate demands its row", () => {
    const enrolled = { ...base, b: { total: 4, byFile: { "z.rb": 4 } } };
    expect(raises(THROWS, base, enrolled)).toEqual([]);
    expect(raises(SURFACE, {}, { b: { novel: 1, total: 9 } })).toEqual([]);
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

  it("reads a register file the base lacks from 0, and takes a receipt for it", async () => {
    await write(PREDICATES, { actioncontroller: 5 });
    await commit("hand edit");
    await expect(gate()).rejects.toThrow(`${PREDICATES} actioncontroller: 0 → 5`);
    await commit(`enroll\n\nRaises-mark: ${PREDICATES} actioncontroller 5 first measured`);
    await expect(gate()).resolves.toContain(`receipted: ${PREDICATES} actioncontroller: 0 → 5`);
  });

  it("passes a lowered counter, a new key or register, and a removed one", async () => {
    await write(SURFACE, { a: { novel: 0, total: 6 }, c: { novel: 7 } });
    await write("packages/c/parity/arm-throw-mark.json", { c: { total: 5 } });
    await rm(path.join(root, UNREVIEWED));
    await commit("tighten");
    await expect(gate()).resolves.toContain("mark gate: OK (2 register(s) changed");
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
