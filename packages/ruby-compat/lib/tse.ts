import { getFs, getPath } from "./fs-adapter.js";
import { LoadError } from "./load-error.js";
import type { Binding } from "./variable.js";

/** @noRailsEquivalent PERMANENT */
export interface TSECompiler {
  putCmd?: string;
  insertCmd?: string;
  preCmd?: string[];
  postCmd?: string[];
}

type Compiled = { default: (this: object) => Promise<string> };

let loads = 0;
const loaded = new Map<string, { source: string | null; mod: Promise<Compiled> }>();

/**
 * Ruby's `ERB` (`vendor/ruby/v3.3.11/lib/erb.rb:335`). `@src` is compiled at build
 * time by `trails-tsc-views build-templates`, not by `ERB::Compiler`, because
 * trails has no eval pipeline (packages/actionview/CLAUDE.md § "Templates are precompiled"); the
 * commands `setEoutvar` writes are therefore not read back.
 *
 * @noRailsEquivalent PERMANENT
 */
export class TSE {
  /** @noRailsEquivalent PERMANENT */
  src: string;
  /** @noRailsEquivalent PERMANENT */
  filename: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  lineno = 0;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    str: string,
    { trimMode = null, eoutvar = "_erbout" }: { trimMode?: string | null; eoutvar?: string } = {},
  ) {
    const compiler: TSECompiler & { trimMode: string | null } = { trimMode };
    this.setEoutvar(compiler, eoutvar);
    this.src = str;
  }

  /** @noRailsEquivalent PERMANENT */
  setEoutvar(compiler: TSECompiler, eoutvar: string = "_erbout"): void {
    compiler.putCmd = `${eoutvar}.<<`;
    compiler.insertCmd = `${eoutvar}.<<`;
    compiler.preCmd = [`${eoutvar} = +''`];
    compiler.postCmd = [eoutvar];
  }

  /**
   * `ERB#result` (`vendor/ruby/v3.3.11/lib/erb.rb:425-430`) evals `@src` in
   * `b`; here the precompiled module's default export runs with `this` bound
   * to `b`'s receiver. `@src` is fixed when the ERB object is built, so the
   * module is imported again only when the compiled file holds other source:
   * Node never frees an ES module. A file the fs adapter cannot read, one that
   * only `pathToFileURL` resolves, is imported on each call.
   *
   * @noRailsEquivalent PERMANENT
   */
  async result(b: Binding): Promise<string> {
    if (this.filename == null) throw new LoadError("cannot load such file -- (erb)");
    const compiled = `${this.filename}.js`;
    const { pathToFileURL } = getPath();
    const url =
      pathToFileURL !== undefined
        ? pathToFileURL(compiled)
        : new URL(compiled.replace(/[%#?]/g, encodeURIComponent), "file:///");
    const key = url.href;
    const source = await getFs()
      .readFile(compiled, "utf8")
      .catch(() => null);
    let entry = loaded.get(key);
    if (entry === undefined || source === null || entry.source !== source) {
      if (entry !== undefined) url.search = `?${(loads += 1)}`;
      entry = { source, mod: import(url.href) as Promise<Compiled> };
      loaded.set(key, entry);
    }
    let mod: Compiled;
    try {
      mod = await entry.mod;
    } catch (error) {
      entry.source = null;
      if (
        (error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND" ||
        !(error as Error).message.includes(compiled)
      ) {
        throw error;
      }
      throw new LoadError(`cannot load such file -- ${compiled}`);
    }
    return mod.default.call(b.receiver);
  }
}
