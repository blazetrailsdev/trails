import { isPlainObject } from "@blazetrails/activesupport";

export async function traversePath(
  this: { content(): Promise<Record<string, unknown>> },
  ...keys: string[]
): Promise<unknown> {
  let memo: unknown = await this.content();
  for (const key of keys) {
    if (!isPlainObject(memo) || memo[key] == null) return null;
    memo = memo[key];
  }
  return memo;
}
