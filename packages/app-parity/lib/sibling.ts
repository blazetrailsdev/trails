export async function sibling(source: string, published: string): Promise<unknown> {
  try {
    return await import(new URL(`../../${source}`, import.meta.url).href);
  } catch (error) {
    if ((error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND") throw error;
    return import(published);
  }
}

const rubyCompat = (module: string): Promise<unknown> =>
  sibling(`ruby-compat/lib/${module}.ts`, `@blazetrails/ruby-compat/${module}`);

export const { PLURAL_PREDICATE_ALIAS_ROWS } = (await rubyCompat(
  "symbol",
)) as typeof import("../../ruby-compat/lib/symbol.js");

export const { File } = (await rubyCompat(
  "file",
)) as typeof import("../../ruby-compat/lib/file.js");

export const { getPath } = (await rubyCompat(
  "fs-adapter",
)) as typeof import("../../ruby-compat/lib/fs-adapter.js");

export const { Open3 } = (await rubyCompat(
  "open3",
)) as typeof import("../../ruby-compat/lib/open3.js");

export const { rbArgv, setExitCode, stderr } = (await rubyCompat(
  "process-adapter",
)) as typeof import("../../ruby-compat/lib/process-adapter.js");

export const { Dir } = (await rubyCompat("dir")) as typeof import("../../ruby-compat/lib/dir.js");
