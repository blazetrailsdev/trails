import type { Rule } from "eslint";
import type ts from "typescript-6";

export interface NativeRow {
  member: string;
  native: string;
  maxArgs: number;
  kinds?: string[];
  elements?: string[];
  symbolAliases?: string[];
  void?: boolean;
  argumentsDispatch?: boolean;
}

export const NATIVE_REQUIRED: Record<string, NativeRow>;
export const NATIVE_CANDIDATES: Record<string, NativeRow>;
export function isCountedCall(
  entry: NativeRow,
  argumentCount: number,
  isStatement: boolean,
): boolean;
export function receiverNodeIsNative(
  program: ts.Program,
  tsNode: ts.Node,
  entry: NativeRow,
): boolean;

export function argumentNodesAreNative(
  program: ts.Program,
  tsArgs: readonly ts.Node[],
  entry: NativeRow,
): boolean;

declare const rule: Rule.RuleModule;
export default rule;
