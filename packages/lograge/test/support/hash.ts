import { Hash } from "@blazetrails/ruby-compat/hash";

export function hashOf(...pairs: [unknown, unknown][]): Record<string, unknown> {
  const hash = new Hash<unknown, unknown>();
  for (const [key, value] of pairs) hash.set(key, value);
  return hash as never;
}
