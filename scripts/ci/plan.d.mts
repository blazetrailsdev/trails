export interface Lane {
  run: boolean;
  matrix?: Record<string, unknown>;
  steps?: Record<string, boolean>;
}
export interface LaneSpec {
  gate?: string;
  disabled?: boolean;
  sat?: string;
}
export interface PackageManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}
export type Gates = Record<string, string>;
export declare const NIGHTLY: string;
export declare const OPT_IN_LABELS: string[];
export const PROMISE_SHARDS: { shard: string; filter: string }[];
export declare const ADDITIVE_CANDIDATE_RE: RegExp;
export declare const INFRA_RE: RegExp;
export declare const INFRA_CARVEOUT_RE: RegExp;
export declare const DB_ADAPTER_RE: RegExp;
export declare const TRAILS_TSC_RE: RegExp;
export declare const TSE_COMPILER_RE: RegExp;
export declare const UNIT_TESTS_RE: RegExp;
export declare const EXAMPLES_RE: RegExp;
export declare const WEBSITE_RE: RegExp;
export declare const COMPARISON_RE: RegExp;
export declare const LINT_ALL_RE: RegExp;
export declare const LINTABLE_RE: RegExp;
export declare const PACKAGE_GATES: Record<string, string[]>;
export declare const LANES: Record<string, LaneSpec>;
export declare function laneClosure(
  suites: string[],
  manifests: Map<string, PackageManifest>,
): Set<string>;
export declare function isAdditiveRegistration(
  file: string,
  body: string,
  files: string[] | null,
): boolean;
export declare function gates(input: {
  files: string[] | null;
  acmr?: string[] | null;
  event?: string;
  schedule?: string;
  labels?: string[];
  versionChanged?: boolean;
  additive?: (file: string) => boolean;
  manifests?: Map<string, PackageManifest>;
  packageGates?: Record<string, string[]>;
}): Gates;
export declare function planInput(outputs: Gates): Gates;
export declare function plan(input: {
  changes: Record<string, string | undefined>;
  event: string;
  schedule?: string;
  draft?: boolean | null;
  fork?: boolean;
  s3PublicRole?: boolean;
  labels?: string[];
}): { lanes: Record<string, Lane>; ar_scope: string };
