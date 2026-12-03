import type { Gen } from "./gen.js";

export interface Spec {
  name: string;
  ts: (...args: never[]) => unknown;
  rb: string;
  rbSetup?: string;
  args: Gen[];
  count?: number;
}

export const defineSpec = (s: Spec): Spec => s;
