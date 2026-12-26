import { isPlainHash, rbInspect } from "@blazetrails/ruby-compat/object";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";

export function extractOptions<O extends object>(
  values: readonly (string | O)[],
): [names: string[], options: O] {
  const last = values.at(-1);
  if (isPlainHash(last)) return [values.slice(0, -1) as string[], last];
  return [[...values] as string[], {} as O];
}

export const symInspect = (name: string): string => rbInspect(stringToSym(name));
