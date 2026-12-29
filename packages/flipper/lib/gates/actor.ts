import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import { Actor as ActorType } from "../types/actor.js";

export class Actor extends Gate {
  override get name(): string {
    return "actor";
  }

  override get key(): string {
    return "actors";
  }

  override get dataType(): string {
    return "set";
  }

  override isEnabled(value: ReadonlySet<string>): boolean {
    return !isEmpty(value);
  }

  override isOpen(context: FeatureCheckContext): boolean {
    if (!context.isActors()) return false;

    const enabledActors = context.values.actors;
    if (isEmpty(enabledActors)) return false;

    return context.actors.some((actor) => enabledActors.has(actor.value));
  }

  override wrap(actor: unknown): ActorType {
    return ActorType.wrap(actor);
  }

  override isProtects(actor: unknown): boolean {
    return ActorType.isWrappable(actor);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Actor, null, "Flipper::Gates::Actor"]]);
