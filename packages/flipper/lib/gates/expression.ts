import { update } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import {
  isPlainHash,
  rbCheckFuncall,
  rbInspect,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { Expression as FlipperExpression, UnknownFunction } from "../expression.js";
import type { Constant } from "../expression/constant.js";
import type { FeatureCheckContext } from "../feature-check-context.js";
import { Gate } from "../gate.js";
import type { Actor } from "../types/actor.js";

export class Expression extends Gate {
  override get name(): string {
    return "expression";
  }

  override get key(): string {
    return "expression";
  }

  override get dataType(): string {
    return "json";
  }

  override isEnabled(value: object | null | undefined): boolean {
    return value != null && !isEmpty(value);
  }

  override async isOpen(context: FeatureCheckContext): Promise<boolean> {
    try {
      const data = context.values.expression;
      if (data == null || isEmpty(data)) return false;
      const expression = FlipperExpression.build(data);

      if (context.actors == null || context.actors.length === 0) {
        return await this.evaluate(expression, context, Expression.DEFAULT_PROPERTIES, null);
      } else {
        for (const actor of context.actors) {
          if (await this.evaluate(expression, context, this.properties(actor), actor)) return true;
        }
        return false;
      }
    } catch (e) {
      if (!(e instanceof UnknownFunction)) throw e;
      return false;
    }
  }

  override isProtects(thing: unknown): boolean {
    return rbObjIsKindOf(thing, FlipperExpression) || isPlainHash(thing) || thing instanceof Map;
  }

  override wrap(thing: unknown): FlipperExpression | Constant {
    return FlipperExpression.build(thing);
  }

  static readonly DEFAULT_PROPERTIES: Readonly<Record<string, unknown>> = Object.freeze({});

  /** @internal */
  private async evaluate(
    expression: FlipperExpression | Constant,
    context: FeatureCheckContext,
    properties: Readonly<Record<string, unknown>>,
    actor: Actor | null,
  ): Promise<boolean> {
    return rtest(
      await expression.evaluate({
        featureName: context.featureName,
        properties,
        actor,
        featureResolver: context.featureResolver,
        flipperInstanceKey: context.instanceKey,
      }),
    );
  }

  /** @internal */
  private properties(actor: Actor | null): Readonly<Record<string, unknown>> {
    if (actor == null) return Expression.DEFAULT_PROPERTIES;

    const properties: Record<string, unknown> = {};

    if (rbObjRespondTo(actor, "flipperProperties")) {
      const flipperProperties = rbCheckFuncall(actor, "flipperProperties");

      update(properties, flipperProperties as Record<string, unknown> | Map<string, unknown>);
    } else {
      warn(`${rbInspect(actor)} does not respond to \`flipper_properties\` but should.`);
    }

    if (rbObjRespondTo(actor, "flipperId")) {
      properties["flipper_id"] = rbCheckFuncall(actor, "flipperId");
    }

    return properties;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Expression, null, "Flipper::Gates::Expression"]]);
