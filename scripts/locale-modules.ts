import { basename, dirname, relative, resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";

export const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "../..");

export type Leaf = string | symbol | number | boolean | null;
export type Tree = { [key: string]: Tree | Tree[] | Leaf | Leaf[] };

/** A parsed YAML document with each mapping as a plain object. */
export function toTree(value: unknown): Tree[string] {
  if (Array.isArray(value)) return value.map(toTree) as Leaf[];
  if (!(value instanceof Map)) return value as Leaf;
  return Object.fromEntries([...value].map(([key, child]) => [key as string, toTree(child)]));
}

/** The TS source exporting `expression` under the locale's own name, whether or not it is an identifier. */
export async function localeModule(
  filepath: string,
  expression: string,
  preamble = "",
): Promise<string> {
  const locale = basename(filepath, ".ts");
  const body = `Record<string, unknown> = ${expression};`;
  const code = /^[a-z]+$/.test(locale)
    ? `export const ${locale}: ${body}`
    : `const locale: ${body}\nexport { locale as ${JSON.stringify(locale)} };`;
  return prettier.format(preamble + code, {
    ...(await prettier.resolveConfig(filepath)),
    filepath,
  });
}

/** Writes each module under `out`, by its path there. */
export async function writeModules(out: string, modules: Map<string, string>): Promise<void> {
  for (const [file, code] of modules) {
    const filepath = resolve(out, file);
    if (relative(out, filepath).startsWith("..")) throw new Error(`${file} is outside ${out}`);
    await mkdir(dirname(filepath), { recursive: true });
    await writeFile(filepath, code);
  }
}
