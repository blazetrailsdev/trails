import { rtest } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import { Group as GroupType } from "../types/group.js";

export class Group extends Gate {
  override get name(): string {
    return "group";
  }

  override get key(): string {
    return "groups";
  }

  override get dataType(): string {
    return "set";
  }

  override isEnabled(value: ReadonlySet<string>): boolean {
    return !isEmpty(value);
  }

  /** @missingRailsCall any? — PERMANENT */
  override async isOpen(context: FeatureCheckContext): Promise<boolean> {
    if (!context.isActors()) return false;

    for (const name of context.values.groups) {
      for (const actor of context.actors) {
        if (rtest(await context.groupResolver.group(name).isMatch(actor, context))) return true;
      }
    }
    return false;
  }

  override wrap(thing: unknown): GroupType {
    return GroupType.wrap(isSymbol(thing) ? symbolToS(thing) : thing);
  }

  override isProtects(thing: unknown): boolean {
    return thing instanceof GroupType || isSymbol(thing);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Group, null, "Flipper::Gates::Group"]]);
