import { classModule, extend, included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbDefineInspectCustom } from "@blazetrails/ruby-compat/object";
import type { ThingFilter } from "./thing-filter.js";

type FilteredClass = { _filteredAttributeNames?: string[] };

export class ClassMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static filteredAttributes(base: object, ...attributes: string[]): void {
    (base as FilteredClass)._filteredAttributeNames = attributes;
  }

  static filteredAttributeNames(base: object): string[] {
    if (!Object.hasOwn(base, "_filteredAttributeNames")) return [];

    return (base as FilteredClass)._filteredAttributeNames ?? [];
  }

  filteredAttributes(...attributes: string[]): void {
    ClassMethods.filteredAttributes(this, ...attributes);
  }

  filteredAttributeNames(): string[] {
    return ClassMethods.filteredAttributeNames(this);
  }
}

const INSPECTED_STRING_VALUE = /"(?:(?:\\.)|[^"\\])*"/;
const INSPECTED_REDACTABLE_VALUE = new RegExp(
  [
    /(@([A-Za-z_]\w*[!?=]?)=)/,
    /([,{]\s*([A-Za-z_]\w*[!?=]?):\s*)/,
    /([,{]\s*:([A-Za-z_]\w*[!?=]?)\s*=>\s*)/,
    /([,{]\s*"([A-Za-z_]\w*[!?=]?)"\s*=>\s*)/,
  ]
    .map((arm) => arm.source)
    .join("|")
    .replace(/^.*$/, `(?:$&)${INSPECTED_STRING_VALUE.source}`),
  "g",
);

export class FilteredAttributes {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static readonly ClassMethods: typeof ClassMethods = ClassMethods;

  /**
   * @missingRailsCall prepend — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  static [included](base: { prototype: { inspect(): string } }): void {
    extend(base, ClassMethods);
    rbDefineInspectCustom(base);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _thingFilter: ThingFilter;

  thingFilter(): ThingFilter {
    return this._thingFilter;
  }

  /** @missingRailsArgs redact_inspected_values — PERMANENT */
  inspect(): string {
    const inspected = rbCallSuper(this, FilteredAttributes.prototype.inspect) as string;
    if (this.thingFilter().things.length === 0) return inspected;

    return this.redactInspectedValues(inspected);
  }

  /** @internal */
  private redactInspectedValues(inspected: string): string {
    const camelize = (name: string) =>
      name.replace(/_([a-z\d])/g, (_, c: string) => c.toUpperCase());
    const things = this.thingFilter().things.map(camelize);
    return inspected.replace(INSPECTED_REDACTABLE_VALUE, (match, ...captures) => {
      const i = [0, 2, 4, 6].find(
        (i) => captures[i] != null && things.includes(camelize(captures[i + 1] as string)),
      );
      return i != null ? `${captures[i]}${this.thingFilter().label}` : match;
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => FilteredAttributes, null, "Auth::Sanitizer::FilteredAttributes"],
  [() => ClassMethods, null, "Auth::Sanitizer::FilteredAttributes::ClassMethods"],
]);
