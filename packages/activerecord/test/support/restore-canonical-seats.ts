import { afterAll } from "vitest";
import { constSet, rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbModName } from "@blazetrails/ruby-compat/object";
import { Base } from "../../lib/base.js";

afterAll(async () => {
  const models = await import("../models/index.js");
  for (const [id, klass] of Object.entries(models)) {
    if (typeof klass !== "function" || rbClassInheritedP(klass, Base) !== true) continue;
    if (rbModName(klass) === id && (TopLevel as Record<string, unknown>)[id] !== klass) {
      constSet(TopLevel, id, klass);
    }
  }
});
