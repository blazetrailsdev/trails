import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import { PercentageOfTime as PercentageOfTimeType } from "../types/percentage-of-time.js";

export class PercentageOfTime extends Gate {
  override get name(): string {
    return "percentage_of_time";
  }

  override get key(): string {
    return "percentage_of_time";
  }

  override get dataType(): string {
    return "integer";
  }

  override isEnabled(value: number | bigint): boolean {
    return value > 0;
  }

  override isOpen(context: FeatureCheckContext): boolean {
    const percentage = context.values.percentageOfTime;
    if (percentage <= 0) return false;
    if (percentage >= 100) return true;
    return kernelRand() < Number(percentage) / 100.0;
  }

  override isProtects(thing: unknown): boolean {
    return thing instanceof PercentageOfTimeType;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfTime, null, "Flipper::Gates::PercentageOfTime"]]);
