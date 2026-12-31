import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { UpstreamSource } from "@blazetrails/parity/vendored-sources";
import { detectLicense, isAllowed, packageLicense, papers, type PapersOptions } from "./papers.js";

const fs = getFs();
const join = (...parts: string[]) => getPath().join(...parts);
const MIT =
  "Copyright (c) 2020 Someone\n\nPermission is hereby granted, free of charge, to any person";

let root: string;

async function put(path: string, content: unknown): Promise<void> {
  await fs.mkdir!(getPath().dirname(join(root, path)), { recursive: true });
  const text = typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n";
  await fs.writeFile!(join(root, path), text);
}

function source(name: string): UpstreamSource {
  return {
    name,
    origin: { type: "git", url: `https://example.com/${name}.git`, ref: "v1" },
    packages: [],
  };
}

function options(sourceDirs: Record<string, string[]>, exceptions = {}): PapersOptions {
  return {
    root,
    sources: Object.keys(sourceDirs).map(source),
    sourceRoot: (s) => join(root, "vendor", s.name, "v1"),
    sourceDirs: new Map(Object.entries(sourceDirs)),
    config: { allowlist: ["MIT", "ISC"], sourcePackages: {}, notes: {}, noteLicenses: {} },
    exceptions,
  };
}

async function write(opts: PapersOptions): Promise<void> {
  for (const [path, text] of (await papers(opts)).writes) await fs.writeFile!(path, text);
}

beforeEach(async () => {
  const cache = join(fs.cwd(), "node_modules", ".cache");
  await fs.mkdir!(cache, { recursive: true });
  root = await fs.mkdtemp!(join(cache, "papers-"));
  await put("packages/app/package.json", {
    name: "app",
    version: "1.0.0",
    license: "MIT",
    files: ["dist"],
    dependencies: { lib: "workspace:*" },
  });
  await put("packages/lib/package.json", {
    name: "lib",
    version: "1.0.0",
    license: "MIT",
    files: ["dist"],
    dependencies: { dep: "^1.0.0" },
  });
  await put("node_modules/dep/package.json", { name: "dep", version: "1.0.0", license: "MIT" });
  await fs.symlink!(join(root, "packages/lib"), join(root, "node_modules/lib"));
  await put("vendor/gem/v1/MIT-LICENSE", MIT);
  await put("vendor/other/v1/LICENSE", MIT);
  await put("LICENSES.md", "# Licensing\n");
  await write(options({ gem: ["lib"] }));
});

afterEach(async () => {
  await fs.rm!(root, { recursive: true, force: true });
});

describe("papers", () => {
  it("is clean after --write", async () => {
    expect((await papers(options({ gem: ["lib"] }))).problems).toEqual([]);
    expect(await fs.readFile(join(root, "packages/lib/NOTICE"), "utf-8")).toContain(
      "gem — Copyright (c) 2020 Someone",
    );
    expect(await fs.readFile(join(root, "LICENSES.md"), "utf-8")).toContain("| lib     | [gem]");
  });

  it("reds an AGPL runtime dependency in every closure that holds it", async () => {
    await put("node_modules/bad/package.json", {
      name: "bad",
      version: "2.0.0",
      license: "AGPL-3.0-or-later",
    });
    const lib = JSON.parse(await fs.readFile(join(root, "packages/lib/package.json"), "utf-8"));
    lib.dependencies.bad = "^2.0.0";
    await put("packages/lib/package.json", lib);
    const { problems } = await papers(options({ gem: ["lib"] }));
    expect(problems).toContain(
      'bad@2.0.0: license "AGPL-3.0-or-later" is not on the allowlist (in the closure of app, lib)',
    );
    const excepted = await papers(
      options({ gem: ["lib"] }, { "bad@2.0.0": "CONVERGEABLE some-story" }),
    );
    expect(excepted.problems.some((p) => p.includes("allowlist"))).toBe(false);
  });

  it("reds an upstream added without --write, up the chain", async () => {
    const { problems } = await papers(options({ gem: ["lib"], other: ["lib"] }));
    expect(problems).toContain("lib: NOTICE is out of date");
    expect(problems).toContain("lib: papers.lock.json is out of date for lib");
    expect(problems).toContain("app: papers.lock.json is out of date for lib");
  });

  it("reds a dependency's license change on a package that holds it only transitively", async () => {
    await put("node_modules/dep/package.json", { name: "dep", version: "1.0.0", license: "ISC" });
    const { problems } = await papers(options({ gem: ["lib"] }));
    expect(problems).toContain("lib: papers.lock.json is out of date for dep@1.0.0");
    expect(problems).toContain("app: papers.lock.json is out of date for dep@1.0.0");
  });

  it("reds a stale license exception", async () => {
    const { problems } = await papers(options({ gem: ["lib"] }, { gone: "CONVERGEABLE x" }));
    expect(problems).toContain(
      "license exception gone matches no disallowed dependency: delete the row",
    );
  });
});

describe("licenses", () => {
  it("detects upstream license text", () => {
    expect(detectLicense(MIT)).toBe("MIT");
    expect(detectLicense("under the [MIT License](https://opensource.org/licenses/MIT).")).toBe(
      "MIT",
    );
    expect(detectLicense("under either the terms of the\n2-clause BSDL")).toBe(
      "BSD-2-Clause OR Ruby",
    );
    expect(detectLicense("Apache License\n Version 2.0, January 2004")).toBe("Apache-2.0");
    expect(
      detectLicense(
        "Permission to use, copy, modify, and/or distribute this software for any\npurpose",
      ),
    ).toBe("ISC");
  });

  it("reads the License section of the README of a gem that has no license file", async () => {
    await put(
      "vendor/readme-only/v1/README.md",
      `# Gem\n\n## License\n\n${MIT}\n\n## Thanks\n\nAll\n`,
    );
    await put("packages/readme/package.json", { name: "@x/readme", license: "MIT" });
    const { writes } = await papers(options({ "readme-only": ["readme"] }));
    const notice = writes.get(join(root, "packages/readme/NOTICE"));
    expect(notice).toContain(`README.md (readme-only)`);
    expect(notice).toContain(MIT);
    expect(notice).not.toContain("Thanks");
  });

  it("reads the License:: blocks of a README.rdoc where there is no license file", async () => {
    await put(
      "vendor/rdoc-only/v1/README.rdoc",
      "= Gem\n\nAuthor::    A\nCopyright:: Copyright (c) 2013 A\nLicense::   Apache License, Version 2.0\n\n= Original\n\nLicense:: Apache License, Version 2.0\n\nTODO:: none\n",
    );
    await put("packages/rdoc/package.json", { name: "@x/rdoc", license: "MIT AND Apache-2.0" });
    const { writes } = await papers(options({ "rdoc-only": ["rdoc"] }));
    const notice = writes.get(join(root, "packages/rdoc/NOTICE"));
    expect(notice).toContain("licensed under Apache-2.0");
    expect(notice).toContain("Copyright (c) 2013 A");
    expect(notice).not.toContain("TODO");
  });

  it("joins trails' MIT with each upstream license", () => {
    const up = (license: string) => ({ license }) as Parameters<typeof packageLicense>[0][number];
    expect(packageLicense([up("MIT")])).toBe("MIT");
    expect(packageLicense([up("MIT AND Apache-2.0"), up("BSD-2-Clause OR Ruby")])).toBe(
      "MIT AND Apache-2.0 AND (BSD-2-Clause OR Ruby)",
    );
  });

  it("adds a note's license to its package's", async () => {
    const opts = options({ gem: ["lib"] });
    opts.config.noteLicenses = { lib: "BSD-2-Clause" };
    opts.config.allowlist.push("BSD-2-Clause");
    await write(opts);
    const json = JSON.parse(await fs.readFile(join(root, "packages/lib/package.json"), "utf-8"));
    expect(json.license).toBe("MIT AND BSD-2-Clause");
    expect((await papers(opts)).problems).toEqual([]);
  });

  it("evaluates SPDX expressions against the allowlist", () => {
    const allow = ["MIT", "Apache-2.0"];
    expect(isAllowed("MIT OR GPL-3.0", allow)).toBe(true);
    expect(isAllowed("MIT AND GPL-3.0", allow)).toBe(false);
    expect(isAllowed("(MIT AND Apache-2.0) OR LGPL-2.1", allow)).toBe(true);
    expect(isAllowed("AGPL-3.0-or-later", allow)).toBe(false);
    expect(isAllowed("UNKNOWN", allow)).toBe(false);
  });
});
