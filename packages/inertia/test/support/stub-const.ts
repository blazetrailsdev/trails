import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet, rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { onTestFinished } from "vitest";

export function stubConst<T>(name: string, value: T): T {
  const orig = constDefined(TopLevel, name) ? constGet(TopLevel, name) : undefined;
  if (orig !== undefined) rbModRemoveConst(TopLevel, name);
  constSet(TopLevel, name, value);
  onTestFinished(() => {
    rbModRemoveConst(TopLevel, name);
    if (orig !== undefined) constSet(TopLevel, name, orig);
  });
  return value;
}
