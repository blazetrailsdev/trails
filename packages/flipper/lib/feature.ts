import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Extended } from "@blazetrails/ruby-compat/include";
import {
  camelized,
  rbInspect,
  rbModName,
  rbObjId,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Adapter, AdapterThing } from "./adapter.js";
import { Strict } from "./adapters/strict.js";
import { GateNotFound, ReservedKeyError } from "./errors.js";
import { Expression } from "./expression.js";
import type { Constant } from "./expression/constant.js";
import type { FeatureResolver } from "./expressions/feature-enabled.js";
import { FeatureCheckContext } from "./feature-check-context.js";
import { GateValues } from "./gate-values.js";
import type { Gate } from "./gate.js";
import { Actor as ActorGate } from "./gates/actor.js";
import { Boolean as BooleanGate } from "./gates/boolean.js";
import { Expression as ExpressionGate } from "./gates/expression.js";
import { Group as GroupGate } from "./gates/group.js";
import { PercentageOfActors as PercentageOfActorsGate } from "./gates/percentage-of-actors.js";
import { PercentageOfTime as PercentageOfTimeGate } from "./gates/percentage-of-time.js";
import type { Groups } from "./groups.js";
import { Noop } from "./instrumenters/noop.js";
import { Actor } from "./types/actor.js";
import { Group } from "./types/group.js";
import { PercentageOfActors } from "./types/percentage-of-actors.js";
import { PercentageOfTime } from "./types/percentage-of-time.js";

type Payload = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export interface Instrumenter {
  instrument<T>(
    name: string,
    payload: Payload,
    block?: (payload: Payload) => T | Promise<T>,
  ): T | null | void | Promise<T | null>;
}

export interface FeatureOptions {
  instrumenter?: Instrumenter;
  groupResolver?: Extended<typeof Groups>;
  featureResolver?: FeatureResolver;
  instanceKey?: string | null;
}

export class Feature {
  static get InstrumentationName(): string {
    return `feature_operation.${TopLevel.Flipper!.InstrumentationNamespace}`;
  }

  /** @internal */
  static readonly GATES_HASH: Readonly<Record<string, Gate>> = Object.freeze({
    boolean: new BooleanGate(),
    expression: new ExpressionGate(),
    actor: new ActorGate(),
    percentage_of_actors: new PercentageOfActorsGate(),
    percentage_of_time: new PercentageOfTimeGate(),
    group: new GroupGate(),
  });

  /** @internal */
  static readonly GATES: readonly Gate[] = Object.freeze(Object.values(Feature.GATES_HASH));

  readonly name: string;
  readonly key: string;
  readonly adapter: Adapter;
  readonly instrumenter: Instrumenter;
  readonly groupResolver: Extended<typeof Groups>;
  readonly featureResolver: FeatureResolver;
  readonly instanceKey: string | null;

  constructor(name: string, adapter: Adapter, options: FeatureOptions = {}) {
    this.name = name;
    this.key = name;
    this.instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
    this.adapter = adapter;
    this.groupResolver = Object.hasOwn(options, "groupResolver")
      ? options.groupResolver!
      : TopLevel.Flipper!;
    this.featureResolver = Object.hasOwn(options, "featureResolver")
      ? options.featureResolver!
      : TopLevel.Flipper!;
    this.instanceKey = options.instanceKey ?? null;
  }

  async enable(thing?: unknown): Promise<boolean> {
    if (arguments.length === 0) thing = true;
    return await this.enableThing(thing, { validateExpression: true });
  }

  async disable(thing?: unknown): Promise<boolean> {
    if (arguments.length === 0) thing = false;
    this.ensureNotReservedBang();
    return await this.instrument("disable", {}, async (payload) => {
      const gate = this.gateFor(thing);
      const wrappedThing = this.wrapFor(gate, thing);

      await this.adapter.add(this);

      payload.gate_name = gate.name;
      payload.thing = wrappedThing;

      return await this.adapter.disable(this, gate, wrappedThing);
    });
  }

  async add(): Promise<boolean> {
    this.ensureNotReservedBang();
    return await this.instrument("add", {}, () =>
      Strict.adding(this.key, () => this.adapter.add(this)),
    );
  }

  async isExist(): Promise<boolean> {
    return await this.instrument("exist?", {}, async () =>
      (await this.adapter.features()).has(this.key),
    );
  }

  async remove(): Promise<boolean> {
    return await this.instrument("remove", {}, () => this.adapter.remove(this));
  }

  async clear(): Promise<boolean> {
    this.ensureNotReservedBang();
    return await this.instrument("clear", {}, () => this.adapter.clear(this));
  }

  async isEnabled(...actors: unknown[]): Promise<boolean> {
    actors = this.wrapActors(actors) as Actor[];

    return await this.instrument(
      "enabled?",
      { thing: actors?.[0] ?? null, actors },
      async (payload) => {
        const context = new FeatureCheckContext({
          featureName: this.name,
          values: await this.gateValues(),
          actors: actors as Actor[] | null,
          feature: this,
        });

        for (const gate of this.gates) {
          if (await gate.isOpen(context)) {
            payload.gate_name = gate.name;
            return true;
          }
        }
        return false;
      },
    );
  }

  async enableExpression(expression: unknown): Promise<boolean> {
    return await this.enable(Expression.build(expression));
  }

  async addExpression(expressionToAdd: unknown): Promise<boolean> {
    expressionToAdd = Expression.build(expressionToAdd);

    const currentExpression = await this.expression();
    const newExpression = currentExpression
      ? currentExpression.add(expressionToAdd)
      : expressionToAdd;

    return await this.enable(newExpression);
  }

  async enableActor(actor: unknown): Promise<boolean> {
    return await this.enable(Actor.wrap(actor));
  }

  async enableGroup(group: unknown): Promise<boolean> {
    return await this.enable(Group.wrap(group, this.groupResolver));
  }

  async enablePercentageOfTime(percentage: unknown): Promise<boolean> {
    return await this.enable(PercentageOfTime.wrap(percentage));
  }

  async enablePercentageOfActors(percentage: unknown): Promise<boolean> {
    return await this.enable(PercentageOfActors.wrap(percentage));
  }

  async disableExpression(): Promise<boolean> {
    return await this.disable(TopLevel.Flipper!.all());
  }

  async removeExpression(expressionToRemove: unknown): Promise<boolean | null> {
    const currentExpression = await this.expression();
    if (currentExpression) {
      const remaining = currentExpression
        .remove(Expression.build(expressionToRemove))
        .pruneEmptyGroups();

      if (remaining == null) {
        return await this.disableExpression();
      } else {
        return await this.enableThing(remaining, { validateExpression: false });
      }
    }
    return null;
  }

  async disableActor(actor: unknown): Promise<boolean> {
    return await this.disable(Actor.wrap(actor));
  }

  async disableGroup(group: unknown): Promise<boolean> {
    return await this.disable(Group.wrap(group, this.groupResolver));
  }

  async disablePercentageOfTime(): Promise<boolean> {
    return await this.disable(new PercentageOfTime(0));
  }

  async disablePercentageOfActors(): Promise<boolean> {
    return await this.disable(new PercentageOfActors(0));
  }

  async state(): Promise<"on" | "off" | "conditional"> {
    const values = await this.gateValues();
    const boolean = this.gate("boolean");
    const nonBooleanGates = this.gates.filter((gate) => gate !== boolean);

    if (values.boolean || rbEqual(values.percentageOfTime, 100)) {
      return "on";
    } else if (
      nonBooleanGates.some((gate) =>
        gate.isEnabled(values[camelized(gate.key) as keyof GateValues]),
      )
    ) {
      return "conditional";
    } else {
      return "off";
    }
  }

  async isOn(): Promise<boolean> {
    return (await this.state()) === "on";
  }

  async isOff(): Promise<boolean> {
    return (await this.state()) === "off";
  }

  async isConditional(): Promise<boolean> {
    return (await this.state()) === "conditional";
  }

  async gateValues(): Promise<GateValues> {
    const adapterValues = await this.adapter.get(this);
    return new GateValues(adapterValues);
  }

  /** @missingRailsCall to_set — PERMANENT */
  async enabledGroups(): Promise<Set<Group>> {
    return new Set([...(await this.groupsValue())].map((name) => this.groupResolver.group(name)));
  }
  declare groups: Feature["enabledGroups"];

  async disabledGroups(): Promise<Set<Group>> {
    const groups = this.groupResolver.groups();
    const enabledGroups = await this.enabledGroups();
    return new Set([...groups].filter((group) => !enabledGroups.has(group)));
  }

  async expression(): Promise<Expression | Constant | null> {
    const expressionValue = await this.expressionValue();
    return expressionValue != null && expressionValue !== false
      ? Expression.build(expressionValue)
      : null;
  }

  async groupsValue(): Promise<Set<string>> {
    return (await this.gateValues()).groups;
  }

  async expressionValue(): Promise<unknown> {
    return (await this.gateValues()).expression;
  }

  async actorsValue(): Promise<Set<string>> {
    return (await this.gateValues()).actors;
  }

  async booleanValue(): Promise<boolean> {
    return (await this.gateValues()).boolean;
  }

  async percentageOfActorsValue(): Promise<number | bigint> {
    return (await this.gateValues()).percentageOfActors;
  }

  async percentageOfTimeValue(): Promise<number | bigint> {
    return (await this.gateValues()).percentageOfTime;
  }

  async enabledGates(): Promise<Gate[]> {
    const values = await this.gateValues();
    return this.gates.filter((gate) =>
      gate.isEnabled(values[camelized(gate.key) as keyof GateValues]),
    );
  }

  async enabledGateNames(): Promise<string[]> {
    return (await this.enabledGates()).map((gate) => gate.name);
  }

  async disabledGates(): Promise<Gate[]> {
    const enabledGates = await this.enabledGates();
    return this.gates.filter((gate) => !enabledGates.includes(gate));
  }

  async disabledGateNames(): Promise<string[]> {
    return (await this.disabledGates()).map((gate) => gate.name);
  }

  toString(): string {
    return this.name;
  }

  toParam(): string {
    return this.toString();
  }

  inspect(): string {
    const attributes = [
      `name=${rbInspect(`:${this.name}`)}`,
      `adapter=${rbInspect(`:${this.adapter.name}`)}`,
    ];
    return `#<${rbModName(this.constructor) ?? ""}:${rbObjId(this)} ${attributes.join(", ")}>`;
  }

  get gates(): readonly Gate[] {
    return Feature.GATES;
  }

  get gatesHash(): Readonly<Record<string, Gate>> {
    return Feature.GATES_HASH;
  }

  gate(name: string): Gate | null {
    return Object.hasOwn(this.gatesHash, name) ? this.gatesHash[name] : null;
  }

  gateFor(actor: unknown): Gate {
    const gate = this.gates.find((gate) => gate.isProtects(actor));
    if (!gate) throw new GateNotFound(actor);
    return gate;
  }

  /** @internal */
  private wrapFor(gate: Gate, thing: unknown): AdapterThing {
    return (
      gate.name === "group" ? Group.wrap(thing, this.groupResolver) : gate.wrap(thing)
    ) as AdapterThing;
  }

  /** @internal */
  private async enableExpressionFromSync(expression: unknown): Promise<boolean> {
    return await this.enableThing(Expression.build(expression), { validateExpression: false });
  }

  /** @internal */
  private async enableThing(
    thing: unknown,
    { validateExpression }: { validateExpression: boolean },
  ): Promise<boolean> {
    this.ensureNotReservedBang();
    return await this.instrument("enable", {}, async (payload) => {
      const gate = this.gateFor(thing);
      const wrappedThing = this.wrapFor(gate, thing);
      if (validateExpression) this.validateExpressionBang(wrappedThing);

      await this.adapter.add(this);

      payload.gate_name = gate.name;
      payload.thing = wrappedThing;

      return await this.adapter.enable(this, gate, wrappedThing);
    });
  }

  /** @internal */
  private validateExpressionBang(expression: AdapterThing): AdapterThing {
    if (expression instanceof Expression && expression.isEmptyGroups()) {
      throw new ArgumentError(
        `${rbInspect(expression.value)} contains empty Any/All groups and cannot be enabled (an empty All matches every actor, an empty Any matches none). Remove the empty groups or add conditions to them.`,
      );
    }

    return expression;
  }

  /** @internal */
  private wrapActors(actors: readonly unknown[]): Actor[] | null {
    if (actors.length === 0) return null;

    const wrapped: Actor[] = [];
    for (const actor of actors) {
      if (Array.isArray(actor)) {
        for (const nestedActor of actor as unknown[]) {
          if (nestedActor != null) wrapped.push(Actor.wrap(nestedActor));
        }
      } else if (actor != null) {
        wrapped.push(Actor.wrap(actor));
      }
    }
    return wrapped.length === 0 ? null : wrapped;
  }

  /** @internal */
  private ensureNotReservedBang(): void {
    if (TopLevel.Flipper!.isReservedKey(this.key)) throw new ReservedKeyError(this.key);
  }

  /** @internal */
  private async instrument<T>(
    operation: string,
    initialPayload: Payload,
    block: (payload: Payload) => T | Promise<T>,
  ): Promise<T> {
    return (await this.instrumenter.instrument(
      Feature.InstrumentationName,
      initialPayload,
      async (payload) => {
        payload.feature = this;
        payload.feature_name = this.name;
        if (this.instanceKey != null) payload.instance = this.instanceKey;
        payload.operation = operation;
        const result = await block(payload);
        payload.result = result;
        return result;
      },
    )) as T;
  }
}

Feature.prototype.groups = Feature.prototype.enabledGroups;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Feature, null, "Flipper::Feature"]]);
