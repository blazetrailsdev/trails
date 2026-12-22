import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LoadError } from "../lib/load-error.js";
import {
  LOAD_PATH,
  isCompiledFile,
  loadIseqEval,
  rbFLoad,
  rbFRequire,
  rbProvide,
  registerFeatureLoad,
  rbRequireLoaded,
  rbFRequireFile,
  registerCompiledFiles,
  resolveTsThenJs,
  setClassDefinedHook,
  setLoadImporter,
} from "../lib/load.js";
import { TopLevel } from "../lib/object.js";
import { constGet, rbModRemoveConst } from "../lib/variable.js";

describe("rbFLoad", () => {
  it("evaluates the file on every call and seats its constant-named exports", async () => {
    const root = await mkdtemp(join(tmpdir(), "trails-rb-f-load-"));
    const fname = join(root, "probe.mjs");
    try {
      await writeFile(fname, `export const RbFLoadProbe = 1;\nexport const helper = 0;\n`);
      expect(await rbFLoad(fname)).toBe(true);
      expect(constGet(Object, "RbFLoadProbe")).toBe(1);
      expect(Object.hasOwn(TopLevel, "helper")).toBe(false);

      await writeFile(fname, `export const RbFLoadProbe = 2;\n`);
      await rbFLoad(fname);
      expect(constGet(Object, "RbFLoadProbe")).toBe(2);
      expect(rbModRemoveConst(Object, "RbFLoadProbe")).toBe(2);
      expect(() => rbModRemoveConst(Object, "RbFLoadProbe")).toThrow(/not defined/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("loadIseqEval", () => {
  it("reports each class the file defines to the class-defined hook on its first evaluation only", async () => {
    const root = await mkdtemp(join(tmpdir(), "trails-load-iseq-eval-"));
    const fname = join(root, "probe.mjs");
    const defined: Array<[object, object]> = [];
    setClassDefinedHook((superclass, klass) => defined.push([superclass, klass]));
    try {
      await writeFile(
        fname,
        `export class LoadIseqParent {}\nexport class LoadIseqChild extends LoadIseqParent {}\nexport const lowerCase = class {};\n`,
      );
      const exports = await loadIseqEval(fname);
      const child = defined.filter(([, klass]) => klass === exports.LoadIseqChild);
      expect(child).toEqual([[exports.LoadIseqParent, exports.LoadIseqChild]]);
      expect(defined.some(([, klass]) => klass === exports.lowerCase)).toBe(false);

      const count = defined.length;
      expect(await loadIseqEval(fname)).toBe(exports);
      expect(defined.length).toBe(count);

      const reloaded = await loadIseqEval(fname, true);
      expect(defined.some(([, klass]) => klass === reloaded.LoadIseqChild)).toBe(true);
    } finally {
      setClassDefinedHook(null);
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("setLoadImporter", () => {
  it("loads a file through the host's import when one is set", async () => {
    const root = await mkdtemp(join(tmpdir(), "trails-load-importer-"));
    const fname = join(root, "probe.mjs");
    const seen: string[] = [];
    setLoadImporter((url) => {
      seen.push(url);
      return import(url);
    });
    try {
      await writeFile(fname, `export const LoadImporterProbe = 1;\n`);
      await rbFLoad(fname);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toContain("probe.mjs");
      expect(rbModRemoveConst(Object, "LoadImporterProbe")).toBe(1);
    } finally {
      setLoadImporter(null);
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("registerCompiledFiles", () => {
  it("loads a registered path through its thunk on the first load only", async () => {
    const root = await mkdtemp(join(tmpdir(), "trails-rb-f-compiled-"));
    const fname = join(root, "compiled.js");
    try {
      await writeFile(fname, `export const RbFCompiledProbe = "disk";\n`);
      let calls = 0;
      registerCompiledFiles(root, {
        "compiled.js": async () => {
          calls += 1;
          return { RbFCompiledProbe: "thunk" };
        },
      });
      expect(await rbFRequireFile(fname)).toBe(true);
      expect(calls).toBe(1);
      expect(constGet(Object, "RbFCompiledProbe")).toBe("thunk");
      expect(await rbFRequireFile(fname)).toBe(false);

      await rbFLoad(fname);
      expect(calls).toBe(1);
      expect(rbModRemoveConst(Object, "RbFCompiledProbe")).toBe("disk");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("finds a registered path that is not on disk", async () => {
    let calls = 0;
    registerCompiledFiles("/nonexistent-trails-root", {
      "absent.js": async () => {
        calls += 1;
        return {};
      },
    });
    expect(await rbFRequireFile("/nonexistent-trails-root/absent.js")).toBe(true);
    expect(calls).toBe(1);
  });

  it("finds a registered path named through a relative segment", async () => {
    let calls = 0;
    registerCompiledFiles("/nonexistent-trails-root", {
      "dotted.js": async () => {
        calls += 1;
        return {};
      },
    });
    expect(await rbFLoad("/nonexistent-trails-root/sub/../dotted.js")).toBe(true);
    expect(calls).toBe(1);
  });

  it("loads a registered path with no source through its thunk on every load", async () => {
    let calls = 0;
    registerCompiledFiles("/nonexistent-trails-root", {
      "repeat.js": async () => {
        calls += 1;
        return {};
      },
    });
    expect(isCompiledFile("/nonexistent-trails-root/repeat.js")).toBe(true);
    expect(isCompiledFile("/nonexistent-trails-root/unregistered.js")).toBe(false);
    await rbFLoad("/nonexistent-trails-root/repeat.js");
    await rbFLoad("/nonexistent-trails-root/repeat.js");
    expect(calls).toBe(2);
  });
});

describe("rbFRequireFile", () => {
  async function withLoadPath(block: (root: string) => Promise<void>): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), "trails-rb-f-require-"));
    LOAD_PATH.push(root);
    try {
      await block(root);
    } finally {
      LOAD_PATH.splice(LOAD_PATH.indexOf(root), 1);
      await rm(root, { recursive: true, force: true });
    }
  }

  it("finds feature.ts when no feature.js is on the load path", async () => {
    await withLoadPath(async (root) => {
      await writeFile(join(root, "rb_f_require_ts.ts"), `export const RbFRequireTs = "ts";\n`);
      expect(await rbFRequireFile("rb_f_require_ts")).toBe(true);
      expect(rbModRemoveConst(Object, "RbFRequireTs")).toBe("ts");
    });
  });

  it("prefers feature.js over feature.ts in the same directory", async () => {
    await withLoadPath(async (root) => {
      await writeFile(join(root, "rb_f_require_both.js"), `export const RbFRequireBoth = "js";\n`);
      await writeFile(join(root, "rb_f_require_both.ts"), `export const RbFRequireBoth = "ts";\n`);
      expect(await rbFRequireFile("rb_f_require_both")).toBe(true);
      expect(rbModRemoveConst(Object, "RbFRequireBoth")).toBe("js");
    });
  });

  it("searches a feature with an explicit extension as given", async () => {
    await withLoadPath(async (root) => {
      await writeFile(join(root, "rb_f_require_ext.js"), `export const RbFRequireExt = "js";\n`);
      await writeFile(join(root, "rb_f_require_ext.ts"), `export const RbFRequireExt = "ts";\n`);
      expect(await rbFRequireFile("rb_f_require_ext.ts")).toBe(true);
      expect(rbModRemoveConst(Object, "RbFRequireExt")).toBe("ts");
    });
  });
});

describe("resolveTsThenJs", () => {
  it("answers the .js sibling of a .ts file a compiled tree ships as .js", async () => {
    const root = await mkdtemp(join(tmpdir(), "trails-resolve-ts-js-"));
    try {
      await writeFile(join(root, "config.js"), "");
      expect(resolveTsThenJs(join(root, "config.ts"))).toBe(join(root, "config.js"));
      await writeFile(join(root, "config.ts"), "");
      expect(resolveTsThenJs(join(root, "config.ts"))).toBe(join(root, "config.ts"));
      expect(resolveTsThenJs(join(root, "missing.ts"))).toBe(join(root, "missing.ts"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("serves a .ts lookup from a compiled map's .js key", () => {
    registerCompiledFiles("/compiled-ts-js-probe", { "config.js": async () => ({}) });
    expect(isCompiledFile("/compiled-ts-js-probe/config.ts")).toBe(true);
    expect(resolveTsThenJs("/compiled-ts-js-probe/config.ts")).toBe(
      "/compiled-ts-js-probe/config.ts",
    );
  });
});

describe("loadImport", () => {
  it("asks every registered table's import before the host's own", async () => {
    vi.resetModules();
    const load = await import("../lib/load.js");
    const importer = async () => ({ from: "importer" });
    load.setLoadImporter(importer);
    expect(await load.loadImport("file:///a/x.js")).toEqual({ from: "importer" });

    const graph = (root: string) => (url: string) =>
      url.startsWith(`file://${root}/`) ? Promise.resolve({ from: root }) : undefined;
    load.registerCompiledFiles("/a", {}, graph("/a"));
    load.registerCompiledFiles("/b", {}, graph("/b"));
    expect(await load.loadImport("file:///a/x.js", importer)).toEqual({ from: "/a" });
    expect(await load.loadImport("file:///b/x.js", importer)).toEqual({ from: "/b" });
    expect(
      await load.loadImport("data:text/javascript,export const own = 1", importer),
    ).toMatchObject({
      own: 1,
    });
    vi.resetModules();
  });
});

describe("rbFRequire", () => {
  it("makes a concurrent require wait for the load in flight", async () => {
    const seat: { Klass?: unknown } = {};
    let finish!: () => void;
    const evaluated = new Promise<void>((resolve) => (finish = resolve));
    let calls = 0;
    const loadPath = {
      "concurrent/probe": async () => {
        calls += 1;
        if (calls > 1) return {};
        await evaluated;
        seat.Klass = class {};
        return {};
      },
    };
    const first = rbFRequire(loadPath, "concurrent/probe");
    const second = rbFRequire(loadPath, "concurrent/probe").then((loaded) => {
      expect(seat.Klass).toBeDefined();
      return loaded;
    });
    finish();
    expect(await Promise.all([first, second])).toEqual([true, false]);
    expect(calls).toBe(1);
  });

  it("lets a waiter load the feature itself when the load in flight fails", async () => {
    let fail!: () => void;
    const failed = new Promise<void>((_, reject) => (fail = () => reject(new Error("boom"))));
    let calls = 0;
    const loadPath = {
      "concurrent/failing": async () => {
        calls += 1;
        if (calls === 1) await failed;
        return {};
      },
    };
    const first = rbFRequire(loadPath, "concurrent/failing");
    const second = rbFRequire(loadPath, "concurrent/failing");
    fail();
    await expect(first).rejects.toThrow("boom");
    expect(await second).toBe(true);
    expect(calls).toBe(2);
  });
});

describe("rbProvide", () => {
  it("marks a feature loaded without loading it", async () => {
    const load = vi.fn(async () => ({}));
    rbProvide("trails-test/provided");
    expect(rbRequireLoaded("trails-test/provided")).toEqual({});
    expect(await rbFRequire({ "trails-test/provided": load }, "trails-test/provided")).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it("leaves a feature it never provided unloaded", () => {
    expect(() => rbRequireLoaded("trails-test/never-provided")).toThrow(LoadError);
  });
});

describe("registerFeatureLoad", () => {
  it("loads a feature under its root on the first require only", async () => {
    const load = vi.fn(() => true);
    registerFeatureLoad("trails-test/sync", load);
    expect(load).not.toHaveBeenCalled();
    expect(rbRequireLoaded("trails-test/sync/a")).toEqual({});
    rbRequireLoaded("trails-test/sync/a");
    rbRequireLoaded("trails-test/sync");
    expect(load.mock.calls).toEqual([["trails-test/sync/a"], ["trails-test/sync"]]);
    expect(() => rbRequireLoaded("trails-test/synced")).toThrow(LoadError);
  });

  it("raises LoadError for a feature that is absent or that the platform cannot load", () => {
    for (const code of ["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND"]) {
      registerFeatureLoad(`trails-test/${code}`, () => {
        throw Object.assign(new Error("Cannot find module"), { code });
      });
    }
    registerFeatureLoad("trails-test/unloadable", () => false);
    for (const feature of [
      "trails-test/MODULE_NOT_FOUND",
      "trails-test/ERR_MODULE_NOT_FOUND",
      "trails-test/unloadable",
    ]) {
      expect(() => rbRequireLoaded(feature)).toThrow(LoadError);
    }
  });

  it("raises what the feature itself raises", () => {
    registerFeatureLoad("trails-test/broken", () => {
      throw new TypeError("boom");
    });
    expect(() => rbRequireLoaded("trails-test/broken")).toThrow(new TypeError("boom"));
  });
});
