/**
 * Shared missing-`rails-api.json` policy for the manifest builders whose
 * output is gitignored (`build-rails-privates-manifest.ts`,
 * `build-rails-file-structure-manifest.ts`).
 *
 * Those builders regenerate an ESLint manifest from
 * `packages/parity/lib/api-compare/output/rails-api.json`, which only exists after
 * `pnpm parity:api` (it needs Ruby + the vendored Rails source). When it is
 * absent they used to write `{ files: {} }` and exit 0, so the rule reading
 * the manifest matched nothing and the gate passed silently — a lint job that
 * looks green while enforcing nothing.
 *
 * Policy now: missing input is a hard error by default. Callers that legitimately
 * run without Ruby (the `prelint` chain, and therefore the standalone Lint CI
 * job) opt in with `--allow-missing`, which restores the empty-manifest write
 * but announces that the rule is inert for that run.
 *
 * A partial `rails-api.json`, one a scoped extraction left holding a package or
 * two, is missing input too: a manifest built from it lists none of the other
 * packages' private methods, and `unbacked-internal-needs-receipt` flags every
 * `@internal` it does not list. A builder run with `--package` asks for that
 * package alone.
 */
import * as fs from "fs";

/** Whether `--allow-missing` was passed on the command line. */
export function allowMissingRailsApi(argv: readonly string[]): boolean {
  return argv.includes("--allow-missing");
}

export interface MissingRailsApiOptions {
  /** Script name used to prefix the console message, e.g. `build-rails-privates-manifest`. */
  scriptName: string;
  /** Absolute path to the expected `rails-api.json`. */
  railsApiPath: string;
  /** Repo-relative path of the manifest that would have been written. */
  manifestName: string;
  /** Name of the ESLint rule(s) that go inert when the manifest is empty. */
  ruleName: string;
  /** Process argv (`process.argv.slice(2)` at the call site). */
  argv: readonly string[];
  /** The compare packages the builder reads; the file is partial without one of them. */
  packages: readonly string[];
}

/**
 * The parsed `rails-api.json`, when it is present and holds every one of
 * `packages`.
 *
 * Returns `null` when it is absent or partial *and* `--allow-missing` was
 * passed: the caller should write its empty manifest and exit 0.
 *
 * Throws otherwise. Callers run this before any work, so throwing gives a
 * non-zero exit plus the remediation command.
 */
export function readRailsApi<T extends { packages: object }>(
  options: MissingRailsApiOptions,
): T | null {
  const { scriptName, railsApiPath, manifestName, ruleName, argv, packages } = options;
  let problem = "is missing";
  if (fs.existsSync(railsApiPath)) {
    const railsApi = JSON.parse(fs.readFileSync(railsApiPath, "utf8")) as T;
    const absent = packages.filter((pkg) => !Object.hasOwn(railsApi.packages, pkg));
    if (absent.length === 0) return railsApi;
    problem = `was written by a scoped run and holds no ${absent.join(", ")}`;
  }

  if (!allowMissingRailsApi(argv)) {
    throw new Error(
      `[${scriptName}] ${railsApiPath} ${problem}, so ${manifestName} cannot be built ` +
        `and \`blazetrails/${ruleName}\` would silently match nothing.\n` +
        `Run \`pnpm parity:api\` to generate it (needs Ruby + \`pnpm vendor:fetch\`), ` +
        `or pass \`--allow-missing\` to accept an inert manifest.`,
    );
  }

  console.warn(
    `[${scriptName}] ${railsApiPath} ${problem}; wrote an EMPTY ${manifestName}. ` +
      `\`blazetrails/${ruleName}\` is INERT for this run and will report nothing. ` +
      `Run \`pnpm parity:api\` to regenerate with real data.`,
  );
  return null;
}
