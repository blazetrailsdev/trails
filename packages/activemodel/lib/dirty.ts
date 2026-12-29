import { Concern, HashWithIndifferentAccess, kernelArray } from "@blazetrails/activesupport";
import { classModule, extend, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbDeclareIvar, rbObjAsString, toS } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

import { AttributeMethods } from "./attribute-methods.js";
import { AttributeSet } from "./attribute-set.js";
import {
  AttributeMutationTracker,
  ForcedMutationTracker,
  NullMutationTracker,
} from "./attribute-mutation-tracker.js";

export interface DirtyOptions {
  from?: unknown;
  to?: unknown;
}

interface DirtyIncludeHost {
  prototype: object;
  attributeMethodSuffix(...suffixes: Array<string | { parameters?: string | null | false }>): void;
  attributeMethodAffix(
    ...affixes: Array<{ prefix?: string; suffix?: string; parameters?: string | null | false }>
  ): void;
}

export class Dirty {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  declare _attributes: AttributeSet;
  /** @internal */
  declare _readAttribute: (attrName: string) => unknown;
  /** @internal */
  declare _mutationsFromDatabase: AttributeMutationTracker | null;
  /** @internal */
  declare _mutationsBeforeLastSave: AttributeMutationTracker | NullMutationTracker | null;

  changesApplied(): void {
    if (this._attributes == null) {
      (this.mutationsFromDatabase as ForcedMutationTracker).finalizeChanges();
    }
    this._mutationsBeforeLastSave = this.mutationsFromDatabase;
    this.forgetAttributeAssignments();
    this._mutationsFromDatabase = null;
  }

  get isChanged(): boolean {
    return this.mutationsFromDatabase.anyChanges();
  }

  get changed(): string[] {
    return this.mutationsFromDatabase.changedAttributeNames();
  }

  attributeChanged(attrName: string | string[], options?: DirtyOptions): boolean | undefined {
    return this.mutationsFromDatabase.isChanged(
      isSymbol(attrName) ? symbolToS(attrName) : rbObjAsString(attrName),
      options,
    );
  }

  attributeWas(attrName: string): unknown {
    return this.mutationsFromDatabase.originalValue(attrName);
  }

  attributePreviouslyChanged(
    attrName: string | string[],
    options?: DirtyOptions,
  ): boolean | undefined {
    return this.mutationsBeforeLastSave.isChanged(
      isSymbol(attrName) ? symbolToS(attrName) : rbObjAsString(attrName),
      options,
    );
  }

  attributePreviouslyWas(attrName: string): unknown {
    return this.mutationsBeforeLastSave.originalValue(attrName);
  }

  restoreAttributes(attrNames: string[] = this.changed): void {
    attrNames.forEach((attrName) => this.restoreAttributeBang(attrName));
  }

  clearChangesInformation(): void {
    this._mutationsBeforeLastSave = null;
    this.forgetAttributeAssignments();
    this._mutationsFromDatabase = null;
  }

  clearAttributeChanges(attrNames: string[]): void {
    attrNames.forEach((attrName) => this.clearAttributeChange(attrName));
  }

  get changedAttributes(): HashWithIndifferentAccess<unknown> {
    return this.mutationsFromDatabase.changedValues();
  }

  get changes(): HashWithIndifferentAccess<[unknown, unknown]> {
    return this.mutationsFromDatabase.changes();
  }

  get previousChanges():
    HashWithIndifferentAccess<[unknown, unknown]> | Record<string, [unknown, unknown]> {
    return this.mutationsBeforeLastSave.changes();
  }

  attributeChangedInPlace(attrName: string): boolean | undefined {
    return this.mutationsFromDatabase.changedInPlace(attrName);
  }

  /** @internal */
  clearAttributeChange(attrName: string): void {
    this.mutationsFromDatabase.forgetChange(
      isSymbol(attrName) ? symbolToS(attrName) : toS(attrName),
    );
  }

  /** @internal */
  get mutationsFromDatabase(): AttributeMutationTracker {
    return (this._mutationsFromDatabase ??=
      this._attributes != null
        ? new AttributeMutationTracker(this._attributes)
        : new ForcedMutationTracker(this));
  }

  /** @internal */
  forgetAttributeAssignments(): void {
    if (this._attributes != null) {
      this._attributes = this._attributes.map((attr) => attr.forgettingAssignment());
    }
  }

  /** @internal */
  get mutationsBeforeLastSave(): AttributeMutationTracker | NullMutationTracker {
    return (this._mutationsBeforeLastSave ??= NullMutationTracker.instance);
  }

  /** @internal */
  attributeChange(attrName: string): [unknown, unknown] | null {
    return this.mutationsFromDatabase.changeToAttribute(attrName);
  }

  /** @internal */
  attributePreviousChange(attrName: string): [unknown, unknown] | null {
    return this.mutationsBeforeLastSave.changeToAttribute(attrName);
  }

  /** @internal */
  attributeWillChangeBang(attrName: string): unknown {
    return this.mutationsFromDatabase.forceChange(attrName);
  }

  /** @internal */
  restoreAttributeBang(attrName: string): void {
    attrName = isSymbol(attrName) ? symbolToS(attrName) : toS(attrName);
    if (this.attributeChanged(attrName)) {
      Reflect.set(this, attrName, this.attributeWas(attrName));
      this.clearAttributeChange(attrName);
    }
  }
}

export function initializeDup(this: DirtyDupHost, other: unknown): void {
  rbCallSuper(this, initializeDup, other);
  this._mutationsFromDatabase = null;
}

export function initAttributes(
  this: { constructor: { _defaultAttributes?: () => AttributeSet } },
  other: unknown,
): AttributeSet {
  const attrs = rbCallSuper(this, initAttributes, other) as AttributeSet;
  const klass = this.constructor;
  if (klass._defaultAttributes) {
    return klass
      ._defaultAttributes()
      .map((attr) => attr.withValueFromUser(attrs.fetchValue(attr.name!)));
  }
  return attrs;
}

export interface DirtyInternalsHost {
  /** @internal */
  _mutationsBeforeLastSave: AttributeMutationTracker | NullMutationTracker | null;
  /** @internal */
  _mutationsFromDatabase: AttributeMutationTracker | null;
}

export interface DirtyDupHost extends DirtyInternalsHost {
  /** @internal */
  _attributes: AttributeSet;
}

export function asJson(this: object, options: Record<string, unknown> = {}): unknown {
  const except = [
    ...kernelArray(options["except"]),
    "mutations_from_database",
    "mutations_before_last_save",
  ];
  options = { ...options, except };
  return rbCallSuper(this, asJson, options);
}

/** @internal */
export function initInternals(this: DirtyInternalsHost): void {
  rbCallSuper(this, initInternals);
  this._mutationsBeforeLastSave = null;
  this._mutationsFromDatabase = null;
}

Object.assign(Dirty.prototype, { initializeDup, initAttributes, asJson, initInternals });
extend(Dirty, Concern).included(null, function (this: DirtyIncludeHost) {
  this.attributeMethodSuffix("PreviouslyChanged", "Changed", { parameters: "**options" });
  this.attributeMethodSuffix("Change", "WillChange!", "Was", { parameters: false });
  this.attributeMethodSuffix("PreviousChange", "PreviouslyWas", { parameters: false });
  this.attributeMethodAffix({ prefix: "restore", suffix: "!", parameters: false });
  this.attributeMethodAffix({ prefix: "clear", suffix: "Change", parameters: false });
  rbDeclareIvar(this, "@mutations_from_database", "_mutationsFromDatabase");
  rbDeclareIvar(this, "@mutations_before_last_save", "_mutationsBeforeLastSave");
});
include(Dirty, AttributeMethods);
