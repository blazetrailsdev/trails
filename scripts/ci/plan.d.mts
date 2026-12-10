export interface Lane {
  run: boolean;
  matrix?: { shard: number[] };
}
export interface LaneSpec {
  gate: string;
  disabled?: boolean;
}
export declare const NIGHTLY: string;
export declare const LANES: Record<string, LaneSpec>;
export declare function plan(input: {
  changes: Record<string, string>;
  event: string;
  schedule?: string;
  draft?: boolean | null;
  labels?: string[];
}): { lanes: Record<string, Lane>; ar_scope: string };
