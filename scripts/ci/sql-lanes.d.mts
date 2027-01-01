export declare const CORE: string;
export declare const SUITES: string[];
export declare const WEB_STACK: string[];
export declare const WEB_TESTS: string[];
export declare const CLI_TESTS: string[];
export declare const FLIPPER_TESTS: string[];
export declare const FOUNDATION: string[];
export declare function readManifests(packagesDir?: string): Map<string, Record<string, unknown>>;
export declare function upstream(
  suite: string,
  manifests: Map<string, Record<string, unknown>>,
): Set<string>;
export declare function webUpstream(manifests: Map<string, Record<string, unknown>>): Set<string>;
export declare function sqlLanes(
  files: string[],
  manifests?: Map<string, Record<string, unknown>>,
): { activerecord_affected: boolean; ar_scope: string; sqlite_only: boolean };
