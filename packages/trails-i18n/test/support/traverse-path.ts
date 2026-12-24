import { isPlainObject } from "@blazetrails/activesupport";

export function traversePath(content: Record<string, unknown>, ...keys: string[]): unknown {
  let memo: unknown = content;
  for (const key of keys) {
    if (!isPlainObject(memo) || memo[key] == null) return null;
    memo = memo[key];
  }
  return memo;
}
