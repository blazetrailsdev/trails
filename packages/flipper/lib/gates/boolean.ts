import { rtest } from "@blazetrails/ruby-compat/object";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import { Boolean as BooleanType } from "../types/boolean.js";

export class Boolean extends Gate {
  override get name(): string {
    return "boolean";
  }

  override get key(): string {
    return "boolean";
  }

  override get dataType(): string {
    return "boolean";
  }

  override isEnabled(value: unknown): boolean {
    return rtest(value);
  }

  override isOpen(context: FeatureCheckContext): boolean {
    return context.values.boolean;
  }

  override wrap(thing: unknown): BooleanType {
    return BooleanType.wrap(thing);
  }

  override isProtects(thing: unknown): boolean {
    if (thing instanceof BooleanType || typeof thing === "boolean") {
      return true;
    } else {
      return false;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Boolean, null, "Flipper::Gates::Boolean"]]);
