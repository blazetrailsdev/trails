import { isPlainHash, rbInspect } from "@blazetrails/ruby-compat/object";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";

export function extractOptionsBang<O extends object>(values: (string | O)[]): O {
  return isPlainHash(values.at(-1)) ? (values.pop() as O) : ({} as O);
}

export const symInspect = (name: string): string => rbInspect(stringToSym(name));
