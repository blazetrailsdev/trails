import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { fsAdapterConfig, getFs, getPath, registerFsAdapter } from "../lib/fs-adapter.js";
import { TSE } from "../lib/tse.js";

describe("TSE#result", () => {
  it("imports the compiled template through the registered path adapter's pathToFileURL", async () => {
    const root = mkdtempSync(join(tmpdir(), "trails-tse-"));
    writeFileSync(
      join(root, "greeting.tt.js"),
      "export default async function () { return `hello ${this.name}`; }\n",
    );
    const previous = fsAdapterConfig.adapter;
    registerFsAdapter("virtual-urls", getFs(), {
      ...getPath(),
      pathToFileURL: (p: string) => pathToFileURL(join(root, p.replace(/^\/virtual\//, ""))),
    });
    fsAdapterConfig.adapter = "virtual-urls";
    try {
      const tse = new TSE("");
      tse.filename = "/virtual/greeting.tt";
      expect(await tse.result({ receiver: { name: "trails" } })).toBe("hello trails");
    } finally {
      fsAdapterConfig.adapter = previous;
    }
  });

  const counts = globalThis as { tseImports?: number };
  const compiled = (text: string): string =>
    `globalThis.tseImports = (globalThis.tseImports ?? 0) + 1;\nexport default async function () { return ${JSON.stringify(text)}; }\n`;
  const render = (filename: string): Promise<string> => {
    const tse = new TSE("");
    tse.filename = filename;
    return tse.result({ receiver: {} });
  };

  it("imports an unchanged file once, however many times it is rendered", async () => {
    const filename = join(mkdtempSync(join(tmpdir(), "trails-tse-")), "page.tt");
    writeFileSync(`${filename}.js`, compiled("one"));
    counts.tseImports = 0;
    for (let i = 0; i < 5; i++) expect(await render(filename)).toBe("one");
    expect(await Promise.all([render(filename), render(filename)])).toEqual(["one", "one"]);
    expect(counts.tseImports).toBe(1);
  });

  it("renders the new content of a file rewritten between two TSE objects", async () => {
    const filename = join(mkdtempSync(join(tmpdir(), "trails-tse-")), "page.tt");
    writeFileSync(`${filename}.js`, compiled("one"));
    counts.tseImports = 0;
    expect(await render(filename)).toBe("one");
    writeFileSync(`${filename}.js`, compiled("two"));
    expect(await render(filename)).toBe("two");
    expect(await render(filename)).toBe("two");
    expect(counts.tseImports).toBe(2);
  });

  it("imports a file again once it is written after a failed import", async () => {
    const filename = join(mkdtempSync(join(tmpdir(), "trails-tse-")), "page.tt");
    await expect(render(filename)).rejects.toThrow(`cannot load such file -- ${filename}.js`);
    writeFileSync(`${filename}.js`, compiled("one"));
    expect(await render(filename)).toBe("one");
  });
});
