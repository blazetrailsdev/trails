import type { Gen } from "./gen.js";
import type { Wire } from "./wire.js";

export type Outcome =
  | { ok: true; inspect: string; wire: Wire }
  | { ok: false; error_class: string; error_message: string };

export interface PermanentGap {
  match: (args: never[], ts: Outcome, rb: Outcome) => boolean;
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
