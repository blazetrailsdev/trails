import type { Diff } from "./diff.js";

/** @noRailsEquivalent PERMANENT */
export interface DotenvNamespace {
  name: string;
  Diff: typeof Diff;
  Environment: typeof import("./environment.js").Environment;
  Error: typeof import("./missing-keys.js").Error;
  FormatError: typeof import("./parser.js").FormatError;
  MissingKeys: typeof import("./missing-keys.js").MissingKeys;
  Parser: typeof import("./parser.js").Parser;
  Substitutions: {
    name: string;
    Command: typeof import("./substitutions/command.js").Command;
    Variable: typeof import("./substitutions/variable.js").Variable;
  };
  Trails: typeof import("./trails.js").Trails;
  Trailtie: typeof import("./trails.js").Trails;
  VERSION: typeof import("./version.js").VERSION;
  /** @internal */
  _diff: Diff | null;
}

export const Dotenv = {
  name: "Dotenv",
  instrumenter: null,
  _diff: null,
} as Partial<DotenvNamespace> as DotenvNamespace;
