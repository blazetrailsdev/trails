import { Dir } from "./dir.js";
import { File } from "./file.js";
import { requireRailties } from "./load.js";
import { LoadError } from "./load-error.js";
import { TopLevel } from "./object.js";
import { env } from "./process-adapter.js";
import { StandardError } from "./standard-error.js";

/**
 * `Bundler::BundlerError` (`vendor/ruby/v3.3.11/lib/bundler/errors.rb:4`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class BundlerError extends StandardError {}

/**
 * `Bundler::GemfileNotFound` (`vendor/ruby/v3.3.11/lib/bundler/errors.rb:28`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class GemfileNotFound extends BundlerError {}

const TOOLCHAIN = [
  "@blazetrails/activerecord-cli",
  "@blazetrails/app-parity",
  "@blazetrails/parity",
  "@blazetrails/trails-tsc",
  "@blazetrails/vite-plugin-trails",
  "@blazetrails/vitest-matchers",
];

/**
 * `Bundler.require` (`vendor/ruby/v3.3.11/lib/bundler.rb:211`), whose
 * `Bundler::Runtime#require` (`vendor/ruby/v3.3.11/lib/bundler/runtime.rb:40`) is the
 * call a generated `config/application.ts` makes where `application.rb.tt` calls
 * `Bundler.require(*Rails.groups)`. The app's `package.json` is its Gemfile and
 * its `dependencies` are the `:default` group. Its one `devDependencies` map
 * is both the `:development` and the `:test` group, less the build and test
 * tools in `TOOLCHAIN`, which no boot loads. A plugin's `package.json` is its
 * gemspec as well, so the `gem` lines its Gemfile adds after `gemspec` are the
 * names under `bundler`, by group. Each `@blazetrails/*` gem port in
 * a requested group is imported from the app's `node_modules`, as Bundler
 * requires each gem by its name. A port is found
 * in the nearest `node_modules` at or above the app, as Node resolves a bare
 * specifier.
 *
 * @noRailsEquivalent PERMANENT
 */
export const Bundler = {
  BundlerError,
  GemfileNotFound,

  /** @noRailsEquivalent PERMANENT */
  async require(...groups: string[]): Promise<void> {
    if (groups.length === 0) groups = ["default"];
    const gemfile = await Bundler.defaultGemfile();
    const gemRoot = File.dirname(gemfile);
    const { dependencies, devDependencies, bundler } = JSON.parse(
      await File.readAsync(gemfile),
    ) as {
      dependencies?: object;
      devDependencies?: object;
      bundler?: Record<string, string[]>;
    };
    const names = new Set(groups.includes("default") ? Object.keys(dependencies ?? {}) : []);
    if (groups.includes("development") || groups.includes("test")) {
      for (const name of Object.keys(devDependencies ?? {})) {
        if (!TOOLCHAIN.includes(name)) names.add(name);
      }
    }
    for (const group of groups) for (const name of bundler?.[group] ?? []) names.add(name);
    gems: for (const name of names) {
      if (!name.startsWith("@blazetrails/")) continue;
      let root = gemRoot;
      let dir = File.join(root, "node_modules", name);
      while (!(await File.isExistAsync(File.join(dir, "package.json")))) {
        const parent = File.dirname(root);
        if (parent === root) continue gems;
        root = parent;
        dir = File.join(root, "node_modules", name);
      }
      const manifest = File.join(dir, "package.json");
      const json = JSON.parse(await File.readAsync(manifest)) as {
        exports?: unknown;
        main?: string;
      };
      const dot =
        json.exports != null && typeof json.exports === "object" && "." in json.exports
          ? (json.exports as Record<string, unknown>)["."]
          : json.exports;
      const entry =
        typeof dot === "string"
          ? dot
          : dot != null && typeof dot === "object"
            ? ((dot as Record<string, unknown>).import ?? (dot as Record<string, unknown>).default)
            : (json.main ?? "index.js");
      if (typeof entry !== "string") {
        const error = new LoadError(`cannot load such file -- ${name}`);
        error.path = name;
        throw error;
      }
      const requiredFile = File.expandPath(entry, dir);
      if (!(await File.isFileAsync(requiredFile))) continue;
      await import(new URL(`file://${requiredFile}`).href);
    }
    if ((TopLevel as Record<string, unknown>).Trails !== undefined) await requireRailties();
  },

  /**
   * `Bundler::SharedHelpers#default_gemfile`
   * (`vendor/ruby/v3.3.11/lib/bundler/shared_helpers.rb:21`) through
   * `find_gemfile` (`:248-252`): `BUNDLE_GEMFILE` when it is set and not
   * empty, else the nearest `package.json` at or above the working directory.
   *
   * @noRailsEquivalent PERMANENT
   */
  async defaultGemfile(): Promise<string> {
    const given = env.BUNDLE_GEMFILE;
    if (given != null && given !== "") return File.expandPath(given);
    let dir = Dir.pwd();
    for (;;) {
      const gemfile = File.join(dir, "package.json");
      if (await File.isExistAsync(gemfile)) return gemfile;
      const parent = File.dirname(dir);
      if (parent === dir) throw new GemfileNotFound("Could not locate Gemfile");
      dir = parent;
    }
  },
};
