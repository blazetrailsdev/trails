import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { symInspect } from "./sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export interface CallerInfo {
  callerInfo?: string | null;
}

/** @noRailsEquivalent PERMANENT */
function _optionKeys(options: object): unknown[] {
  return options instanceof Map ? [...options.keys()] : Object.keys(options);
}

/** @noRailsEquivalent PERMANENT */
function _splitCallerInfo(rest: readonly (string | CallerInfo)[]): [string[], CallerInfo] {
  const last = rest.at(-1);
  return typeof last === "object" ? [rest.slice(0, -1) as string[], last] : [rest as string[], {}];
}

export const OptionsValidator = {
  assertValidKeysBang(
    options: object,
    ...rest: [...validKeys: string[], callerInfo: CallerInfo] | string[]
  ): void {
    const [validKeys, { callerInfo = null }] = _splitCallerInfo(rest);
    if (_optionKeys(options).length === 0) return;

    const invalidKeys = _optionKeys(options).filter((key) => !validKeys.includes(key as string));
    if (invalidKeys.length === 0) return;

    const callerContext = callerInfo ? ` in ${callerInfo}` : "";
    throw new ArgumentError(
      `Unknown key${invalidKeys.length > 1 ? "s" : ""}: ${invalidKeys.map(symInspect).join(", ")}. Valid keys are: ${validKeys.map(symInspect).join(", ")}${callerContext}`,
    );
  },

  assertExclusiveKeysBang(
    options: object,
    ...rest: [...exclusiveKeys: string[], callerInfo: CallerInfo] | string[]
  ): void {
    const [exclusiveKeys, { callerInfo = null }] = _splitCallerInfo(rest);
    if (_optionKeys(options).length === 0) return;

    const conflictingKeys = exclusiveKeys.filter((key) => _optionKeys(options).includes(key));
    if (conflictingKeys.length <= 1) return;

    const callerContext = callerInfo ? ` in ${callerInfo}` : "";
    throw new ArgumentError(`Conflicting keys: ${conflictingKeys.join(", ")}${callerContext}`);
  },

  validator({
    validKeys = [],
    exclusiveKeyGroups = [],
    callerInfo = null,
  }: {
    validKeys?: readonly string[];
    exclusiveKeyGroups?: readonly (readonly string[])[];
  } & CallerInfo = {}): (options: object) => void {
    return (options) => {
      if (validKeys.length > 0) this.assertValidKeysBang(options, ...validKeys, { callerInfo });

      for (const group of exclusiveKeyGroups) {
        this.assertExclusiveKeysBang(options, ...group, { callerInfo });
      }
    };
  },

  validateAndReturn<T extends object>(options: T, ...validKeys: string[]): T {
    this.assertValidKeysBang(options, ...validKeys);
    return options;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OptionsValidator, null, "StateMachines::OptionsValidator"]]);
