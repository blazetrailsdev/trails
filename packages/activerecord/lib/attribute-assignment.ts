import { rbMakeException } from "@blazetrails/ruby-compat/include";
import { assigningSynchronously, resumingAssignment } from "@blazetrails/activemodel";
import type { Base } from "./base.js";
import { AttributeAssignmentError, MultiparameterAssignmentErrors } from "./errors.js";
import { isSchemaLoaded, loadSchema } from "./model-schema.js";
import { eachPair, eachValue, keys } from "@blazetrails/ruby-compat/hash";
import {
  rbCNilClass,
  rbInspect,
  rbObjRespondTo,
  rbObjAsString,
} from "@blazetrails/ruby-compat/object";
import { rbStrToF, rbStrToI } from "@blazetrails/ruby-compat/string/convert";

interface AttributeAssignmentHost {
  [assigningSynchronously]?: boolean;
  constructor: typeof Base;
  _builtBeforeSchemaLoad?: boolean;
  _attributes: Base["_attributes"];
  writeAttribute(key: string, value: unknown): void;
  attributeWriterMissing(name: string, value: unknown): void;
  /** @internal */
  _assignAttribute(k: string, v: unknown): unknown;
  readAttribute(name: string): unknown;
  /** @internal */
  assignNestedParameterAttributes(pairs: Record<string, unknown>): Promise<void> | void;
  /** @internal */
  assignMultiparameterAttributes(pairs: Record<string, unknown>): void;
}

function isNestedParameterHash(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null || value instanceof Map;
}

/**
 * @internal
 * @inventedArm if — CONVERGEABLE assign-attributes-pending-promise-chain-arms
 * @inventedArm ensureSchemaLoaded — PERMANENT
 * @inventedArm reverseMergeBang — PERMANENT
 */
export function _assignAttributes(
  this: AttributeAssignmentHost,
  attributes: Record<string, unknown> | Map<string, unknown>,
): Promise<void> | void {
  const resume = resumingAssignment(this);
  if (this._builtBeforeSchemaLoad === true) {
    const klass = this.constructor;
    const completeAttributes = (): void => {
      this._builtBeforeSchemaLoad = false;
      this._attributes.reverseMergeBang(klass._defaultAttributes().deepDup());
      klass.defineAttributeMethods();
    };
    loadSchema.call(klass);
    if (isSchemaLoaded.call(klass)) {
      completeAttributes();
    } else if (
      this[assigningSynchronously] !== true &&
      keys(attributes).some((k) => !rbObjRespondTo(this, `${rbObjAsString(k).split("(")[0]}=`))
    ) {
      return klass.ensureSchemaLoaded().then(() => {
        completeAttributes();
        return resume(() => _assignAttributes.call(this, attributes)) as Promise<void> | void;
      });
    }
  }

  let multiParameterAttributes: Record<string, unknown> | null = null;
  let nestedParameterAttributes: Record<string, unknown> | null = null;
  let pending: Promise<void> | undefined;

  eachPair(attributes, (k, v) => {
    const key = rbObjAsString(k);
    if (key.includes("(")) {
      (multiParameterAttributes ??= {})[key] = v;
    } else if (isNestedParameterHash(v)) {
      (nestedParameterAttributes ??= {})[key] = v;
    } else if (pending) {
      pending = pending.then(async () => {
        await resume(() => this._assignAttribute(key, v));
      });
    } else {
      const assigned = this._assignAttribute(key, v);
      if (assigned instanceof Promise) pending = assigned;
    }
  });

  const assignDeferred = (): Promise<void> | void => {
    const nested = (
      nestedParameterAttributes
        ? this.assignNestedParameterAttributes(nestedParameterAttributes)
        : undefined
    ) as Promise<void> | undefined;
    const assignMulti = (): void => {
      if (multiParameterAttributes) this.assignMultiparameterAttributes(multiParameterAttributes);
    };
    return nested ? nested.then(assignMulti) : assignMulti();
  };

  return pending ? pending.then(assignDeferred) : assignDeferred();
}

/**
 * @internal
 * @inventedArm if — CONVERGEABLE assign-attributes-pending-promise-chain-arms
 */
export function assignNestedParameterAttributes(
  this: AttributeAssignmentHost,
  pairs: Record<string, unknown>,
): Promise<void> | void {
  let pending: Promise<void> | undefined;
  for (const [k, v] of Object.entries(pairs)) {
    if (pending) {
      pending = pending.then(async () => {
        await this._assignAttribute(k, v);
      });
    } else {
      const assigned = this._assignAttribute(k, v);
      if (assigned instanceof Promise) pending = assigned;
    }
  }
  return pending;
}

/** @internal */
export function assignMultiparameterAttributes(
  this: AttributeAssignmentHost,
  pairs: Record<string, unknown>,
): void {
  const callstack = extractCallstackForMultiparameterAttributes.call(this, pairs);
  executeCallstackForMultiparameterAttributes.call(this, callstack);
}

/** @internal */
export function executeCallstackForMultiparameterAttributes(
  this: AttributeAssignmentHost,
  callstack: Record<string, Record<number, unknown>>,
): void {
  const errors: AttributeAssignmentError[] = [];
  for (const [name, valuesWithEmptyParameters] of Object.entries(callstack)) {
    let values: Record<number, unknown> | null;
    try {
      if (eachValue(valuesWithEmptyParameters).isAll(rbCNilClass)) {
        values = null;
      } else {
        values = valuesWithEmptyParameters;
      }
      (this as unknown as Record<string, unknown>)[name] = values;
    } catch (ex) {
      errors.push(
        new AttributeAssignmentError(
          `error on assignment ${rbInspect(Object.values(valuesWithEmptyParameters))} to ${name} (${(ex as Error).message})`,
          ex as Error,
          name,
        ),
      );
    }
  }
  if (errors.length !== 0) {
    const errorDescriptions = errors.map((e) => e.message).join(",");
    throw rbMakeException(
      new MultiparameterAssignmentErrors(errors),
      `${errors.length} error(s) on assignment of multiparameter attributes [${errorDescriptions}]`,
    );
  }
}

/** @internal */
export function extractCallstackForMultiparameterAttributes(
  this: AttributeAssignmentHost,
  pairs: Record<string, unknown>,
): Record<string, Record<number, unknown>> {
  const attributes: Record<string, Record<number, unknown>> = {};

  for (const [multiparameterName, value] of Object.entries(pairs)) {
    const attributeName = multiparameterName.split("(")[0];
    attributes[attributeName] ??= {};

    const parameterValue =
      (value as string).length === 0
        ? null
        : typeCastAttributeValue(multiparameterName, value as string);
    attributes[attributeName][findParameterPosition(multiparameterName)] ??= parameterValue;
  }

  return attributes;
}

/** @internal */
export function typeCastAttributeValue(multiparameterName: string, value: string): unknown {
  const md = /\([0-9]*([if])\)/.exec(multiparameterName);
  return md ? { i: rbStrToI, f: rbStrToF }[md[1] as "i" | "f"](value) : value;
}

/** @internal */
export function findParameterPosition(multiparameterName: string): number {
  return rbStrToI([...multiparameterName.matchAll(/\(([0-9]*).*\)/g)][0][1]) as number;
}

export const AttributeAssignment = {
  _assignAttributes,
  assignNestedParameterAttributes,
  assignMultiparameterAttributes,
  executeCallstackForMultiparameterAttributes,
  extractCallstackForMultiparameterAttributes,
  typeCastAttributeValue,
  findParameterPosition,
};
