import type { Gen } from "./gen.js";

export interface PermanentGap {
  match: (...args: never[]) => boolean;
  receipt: string;
}

export interface Spec {
  name: string;
  ts: (...args: never[]) => unknown;
  rb: string;
  rbSetup?: string;
  args: Gen[];
  count?: number;
  permanent?: PermanentGap[];
}

const RECEIPT = /^(?:PERMANENT \S.*|CONVERGEABLE [a-z0-9][a-z0-9-]*)$/;

export const defineSpec = (s: Spec): Spec => {
  for (const { receipt } of s.permanent ?? []) {
    if (!RECEIPT.test(receipt)) {
      throw new Error(
        `${s.name}: receipt ${JSON.stringify(receipt)} is neither PERMANENT <citation> nor CONVERGEABLE <story-id>`,
      );
    }
  }
  return s;
};
