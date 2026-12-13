import { onTestFinished } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export function restoreSeatOnFinish(name: string, owner: object = TopLevel): void {
  const wasSeated = Object.hasOwn(owner, name);
  const seated = (owner as Record<string, unknown>)[name];
  onTestFinished(() => {
    if (wasSeated) constSet(owner, name, seated);
    else delete (owner as Record<string, unknown>)[name];
  });
}
