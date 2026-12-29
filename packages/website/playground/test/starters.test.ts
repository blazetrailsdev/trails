import { glob, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { starterOf } from "@blazetrails/browser-runtime/app-image.ts";
import { importSpecifiers, packageShim, transpile } from "@blazetrails/browser-runtime/modules.ts";
import { PACKAGE_NAMES } from "@blazetrails/browser-runtime/package-names.ts";
import { leftOut } from "@blazetrails/browser-runtime/vite";
import { starterDeclarations } from "../scripts/declarations.ts";
import { DECLARED_ONLY } from "../scripts/declared-only.ts";
import { STARTERS } from "../scripts/images.ts";

describe("PACKAGE_NAMES", () => {
  it("has a list for every starter", () => {
    expect(Object.keys(PACKAGE_NAMES).sort()).toEqual(Object.keys(STARTERS).sort());
  });

  it.each(Object.entries(STARTERS))("lists what %s imports", async (id, [root]) => {
    const listed = [...PACKAGE_NAMES[id], ...(DECLARED_ONLY[id] ?? [])];
    const missing = new Set<string>();
    for await (const file of glob("{app,config,db,lib}/**/*.{ts,tse}", { cwd: root })) {
      const text = await readFile(root + file, "utf8");
      const found = file.endsWith(".ts")
        ? importSpecifiers(transpile(text, `/${file}`, "")).map(({ spec }) =>
            decodeURIComponent(spec),
          )
        : [...text.matchAll(/^import .*from "([^"]+)"|await import\("([^"]+)"/gm)].map(
            ([, from, dynamic]) => from ?? dynamic,
          );
      for (const name of found)
        if (name.startsWith("@blazetrails/") && !listed.includes(name)) missing.add(name);
    }
    expect([...missing]).toEqual([]);
  });
});

describe("starterOf", () => {
  it("reads the starter an app was made from, not its name", () => {
    const app = { id: "a1", name: "blog", starter: "chat", forked_from: null, created_at: 0 };
    expect(starterOf("a1", [app], ["blog", "chat"])).toBe("chat");
    expect(starterOf("a1", [{ ...app, starter: "gone" }], ["blog", "chat"])).toBe("blog");
    expect(starterOf("chat", [], ["blog", "chat"])).toBe("chat");
  });
});

describe("generator templates", () => {
  it("import only what every starter lists", async () => {
    const root = new URL("../../../trailties/dist/generators/", import.meta.url).pathname;
    const imported = new Set<string>();
    for await (const file of glob("**/templates/**/*.tt.js", { cwd: root })) {
      const text = await readFile(root + file, "utf8");
      for (const [, name] of text.matchAll(/(?:from |import\()"(@blazetrails\/[^"\\]+)"/g))
        imported.add(name);
    }
    expect(imported).toContain("@blazetrails/ruby-compat/object");
    for (const names of Object.values(PACKAGE_NAMES))
      expect([...imported].filter((name) => !names.includes(name))).toEqual([]);
  });
});

describe("leftOut", () => {
  const reached = new Map([
    ["blog", new Set(["both.js", "all.js", "blog.js"])],
    ["new", new Set(["both.js", "all.js"])],
    ["chat", new Set(["all.js", "chat.js", "lazy.js"])],
    ["devise", new Set(["lazy.js"])],
  ]);
  const files = ["base.js", "both.js", "all.js", "blog.js", "chat.js", "lazy.js"];

  it("names the chunks only one starter needs, or only lazy ones", () => {
    const out = leftOut(files, reached, new Set(["chat", "devise"]), new Map());
    expect([...out]).toEqual(["blog.js", "chat.js", "lazy.js"]);
  });

  it("keeps the module an eager starter boots from", () => {
    const own = new Map([
      ["blog", "blog.js"],
      ["chat", "chat.js"],
    ]);
    const out = leftOut(files, reached, new Set(["chat", "devise"]), own);
    expect([...out]).toEqual(["chat.js", "lazy.js"]);
  });

  it("names none for a build with one starter", () => {
    expect(
      leftOut(files, new Map([["blog", new Set(["blog.js"])]]), new Set(), new Map()).size,
    ).toBe(0);
  });
});

describe("packageShim", () => {
  it("answers null for a package outside the starter's list", () => {
    const packages = { "@blazetrails/turbo": "/assets/turbo.js" };
    expect(packageShim(packages, "@blazetrails/turbo")).toBe('export * from "/assets/turbo.js";');
    expect(packageShim(packages, "@blazetrails/activestorage")).toBeNull();
    expect(packageShim(packages, "toString")).toBeNull();
  });
});

describe("DECLARED_ONLY", () => {
  it.each(Object.entries(DECLARED_ONLY))("%s runs none of its names", (id, names) => {
    expect(names.filter((name) => PACKAGE_NAMES[id].includes(name))).toEqual([]);
  });

  it("lists each package that only the gallery's setup code imports", async () => {
    const providers = `${STARTERS.devise[0]}providers/`;
    const imported = new Set<string>();
    for await (const file of glob("*.ts", { cwd: providers })) {
      const text = await readFile(providers + file, "utf8");
      for (const [, name] of text.matchAll(/^import .*"(@blazetrails\/[^"]+)"/gm))
        if (!PACKAGE_NAMES.devise.includes(name)) imported.add(name);
    }
    expect([...imported].sort()).toEqual([...DECLARED_ONLY.devise].sort());
  });
});

describe("starterDeclarations", () => {
  it("keeps a package only chat lists out of the shared declarations", async () => {
    const { shared, own } = await starterDeclarations();
    const engine = "/node_modules/@blazetrails/solid-queue/dist/engine.d.ts";
    expect(shared).toHaveProperty(["/node_modules/@blazetrails/trailties/package.json"]);
    expect(shared).not.toHaveProperty([engine]);
    expect(own.chat).toHaveProperty([engine]);
    expect(own.blog).not.toHaveProperty([engine]);

    for (const name of DECLARED_ONLY.devise) {
      expect(own.devise).toHaveProperty([`/node_modules/${name}/package.json`]);
      expect(PACKAGE_NAMES.devise).not.toContain(name);
    }
  }, 120_000);
});
