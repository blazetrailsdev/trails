import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const EXPORT =
  /^export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|const|let)\s+([A-Za-z_$][\w$]*)/gm;
const IMPORT = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"\.\.\/\.\.\/lib\/([^"]+)\.js"/g;

export interface CoverageRow {
  file: string;
  name: string;
  status: "covered" | "uncovered" | "excluded";
}

async function tsFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true });
  return entries.filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts")).sort();
}

export async function citedExports(lib: string): Promise<{ file: string; name: string }[]> {
  const out: { file: string; name: string }[] = [];
  for (const rel of await tsFiles(lib)) {
    const text = await readFile(join(lib, rel), "utf8");
    for (const m of text.matchAll(EXPORT)) {
      const before = text.slice(0, m.index).trimEnd();
      if (!before.endsWith("*/")) continue;
      const doc = before.slice(before.lastIndexOf("/**"));
      if (doc.includes("vendor/ruby/")) out.push({ file: `lib/${rel}`, name: m[1] });
    }
  }
  return out;
}

export async function specImports(specs: string): Promise<Set<string>> {
  const called = new Set<string>();
  for (const rel of await tsFiles(specs)) {
    const text = await readFile(join(specs, rel), "utf8");
    for (const m of text.matchAll(IMPORT)) {
      for (const part of m[1].split(",")) {
        const name = part
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0];
        if (name) called.add(`lib/${m[2]}.ts#${name}`);
      }
    }
  }
  return called;
}

export async function coverage(root: string) {
  const exclude = JSON.parse(
    await readFile(join(root, "fuzz", "coverage-exclude.json"), "utf8"),
  ) as Record<string, string>;
  const cited = await citedExports(join(root, "lib"));
  const called = await specImports(join(root, "fuzz", "specs"));
  const rows: CoverageRow[] = cited.map(({ file, name }) => {
    const key = `${file}#${name}`;
    const status = called.has(key) ? "covered" : key in exclude ? "excluded" : "uncovered";
    return { file, name, status };
  });
  const keys = new Set(cited.map(({ file, name }) => `${file}#${name}`));
  const stale = Object.keys(exclude).filter((k) => !keys.has(k) || called.has(k));
  return { rows, stale };
}
