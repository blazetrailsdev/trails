export async function sibling(source: string, published: string): Promise<unknown> {
  const { href } = new URL(`../../${source}`, import.meta.url);
  try {
    return await import(href);
  } catch (error) {
    const { code, url } = error as { code?: string; url?: string };
    if (code !== "ERR_MODULE_NOT_FOUND" || url?.split("?")[0] !== href) throw error;
    return import(published);
  }
}

const rubyCompat = (module: string): Promise<unknown> =>
  sibling(`ruby-compat/lib/${module}.ts`, `@blazetrails/ruby-compat/${module}`);

export const { PLURAL_PREDICATE_ALIAS_ROWS } = (await rubyCompat(
  "symbol",
)) as typeof import("@blazetrails/ruby-compat/symbol");

export const { BigDecimal } = (await rubyCompat(
  "big-decimal",
)) as typeof import("@blazetrails/ruby-compat/big-decimal");

export const { File } = (await rubyCompat(
  "file",
)) as typeof import("@blazetrails/ruby-compat/file");

export const { getFs, getPath } = (await rubyCompat(
  "fs-adapter",
)) as typeof import("@blazetrails/ruby-compat/fs-adapter");

export const { Open3 } = (await rubyCompat(
  "open3",
)) as typeof import("@blazetrails/ruby-compat/open3");

export const { rbArgv, setExitCode, stderr } = (await rubyCompat(
  "process-adapter",
)) as typeof import("@blazetrails/ruby-compat/process-adapter");

export const { Digest } = (await rubyCompat(
  "digest",
)) as typeof import("@blazetrails/ruby-compat/digest");

export const { Dir } = (await rubyCompat("dir")) as typeof import("@blazetrails/ruby-compat/dir");

export async function globFiles(base: string, glob: string): Promise<string[]> {
  const found = await Dir.globAsync(glob, 0, { base });
  const isFile = await Promise.all(found.map((f) => File.isFileAsync(File.join(base, f))));
  return found.filter((_, i) => isFile[i]).sort();
}

export async function readJson<T>(file: string, missing: T): Promise<T> {
  return (await File.isFileAsync(file)) ? (JSON.parse(await File.readAsync(file)) as T) : missing;
}

export const loadSchemaTsParser = () =>
  sibling(
    "activerecord-cli/lib/tsc-wrapper/schema-ts-parser.ts",
    "@blazetrails/activerecord-cli/schema-ts-parser",
  ) as Promise<typeof import("@blazetrails/activerecord-cli/schema-ts-parser")>;

export async function schemaTsParserSource(): Promise<string> {
  const source = "../../activerecord-cli/lib/tsc-wrapper/schema-ts-parser.ts";
  const file = decodeURIComponent(new URL(source, import.meta.url).pathname);
  if (await File.isFileAsync(file)) return File.readAsync(file);
  const published = import.meta.resolve("@blazetrails/activerecord-cli/schema-ts-parser");
  return File.readAsync(decodeURIComponent(new URL(published).pathname));
}

export const framework = (name: string): Promise<unknown> => import(`@blazetrails/${name}`);

export const loadActiveSupport = () =>
  framework("activesupport").catch(() =>
    sibling("activesupport/lib/index.ts", "@blazetrails/activesupport"),
  ) as Promise<typeof import("@blazetrails/activesupport")>;
