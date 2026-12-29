import { sort } from "@blazetrails/ruby-compat/array";
import { numericMul } from "@blazetrails/ruby-compat/numeric";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import { PercentageOfActors as PercentageOfActorsType } from "../types/percentage-of-actors.js";

export class PercentageOfActors extends Gate {
  override get name(): string {
    return "percentage_of_actors";
  }

  override get key(): string {
    return "percentage_of_actors";
  }

  override get dataType(): string {
    return "integer";
  }

  override isEnabled(value: number | bigint): boolean {
    return value > 0;
  }

  /** @internal */
  static readonly SCALING_FACTOR = 1_000;

  /** @missingRailsArgs join — PERMANENT */
  override isOpen(context: FeatureCheckContext): boolean {
    if (!context.isActors()) return false;

    const percentage = context.values.percentageOfActors;
    if (percentage <= 0) return false;
    if (percentage >= 100) return true;

    const actors = context.actors;
    const id =
      actors.length === 1
        ? `${context.featureName}${actors[0].value}`
        : `${context.featureName}${sort(actors.map((actor) => actor.value)).join("")}`;
    return (
      Zlib.crc32(id) % (100 * PercentageOfActors.SCALING_FACTOR) <
      (numericMul(percentage, PercentageOfActors.SCALING_FACTOR) as number | bigint)
    );
  }

  override isProtects(thing: unknown): boolean {
    return thing instanceof PercentageOfActorsType;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfActors, null, "Flipper::Gates::PercentageOfActors"]]);
