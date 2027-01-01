import { extend, extended, include } from "@blazetrails/ruby-compat/include";
import {
  isModuleIncluded,
  prepend,
  rbModAppendFeatures,
  rbModAppendFeaturesBelow,
  rbModPrependFeatures,
  rbModReopenedIncluders,
} from "@blazetrails/ruby-compat/include";

export class MultipleIncludedBlocks extends Error {
  constructor() {
    super("Cannot define multiple 'included' blocks for a Concern");
    this.name = "MultipleIncludedBlocks";
  }
}

export class MultiplePrependBlocks extends Error {
  constructor() {
    super("Cannot define multiple 'prepended' blocks for a Concern");
    this.name = "MultiplePrependBlocks";
  }
}

type AnyClass = new (...args: never[]) => unknown;

interface ConcernHost {
  _dependencies?: ConcernHost[];
  _includedBlock?: (this: any) => void;
  _prependedBlock?: (this: any) => void;
  ClassMethods?: Record<string, unknown>;
}

const blockLocations = new WeakMap<object, string>();

function sourceLocation(block: object): string {
  let location = blockLocations.get(block);
  if (location === undefined) {
    location = new Error().stack?.split("\n")[3]?.trim() ?? "";
    blockLocations.set(block, location);
  }
  return location;
}

/** @noRailsEquivalent PERMANENT */
function _appendFeaturesBelow(concern: ConcernHost, klass: AnyClass, mod: object): void {
  if (isModuleIncluded(klass, concern)) return;
  for (const dep of concern._dependencies ?? []) _appendFeaturesBelow(dep, klass, mod);
  rbModAppendFeaturesBelow(klass, mod, concern);
  if (Object.hasOwn(concern, "ClassMethods")) extend(klass, concern.ClassMethods!);
  concern._includedBlock?.call(klass);
}

export const Concern = {
  [extended](base: ConcernHost): void {
    Object.defineProperty(base, "_dependencies", { value: [], writable: true, configurable: true });
  },

  /** @inventedArm for — PERMANENT */
  appendFeatures(this: ConcernHost, base: AnyClass | ConcernHost): boolean | void {
    if (Object.hasOwn(base, "_dependencies")) {
      (base as ConcernHost)._dependencies!.push(this);
      for (const klass of rbModReopenedIncluders(base, this)) {
        _appendFeaturesBelow(this, klass, base);
      }
      return false;
    } else {
      if (isModuleIncluded(base, this)) return false;
      for (const dep of this._dependencies!) include(base, dep);
      rbModAppendFeatures(base, this);
      if (Object.hasOwn(this, "ClassMethods")) {
        extend(base as AnyClass, this.ClassMethods!);
      }
      if (Object.hasOwn(this, "_includedBlock")) {
        this._includedBlock!.call(base);
      }
    }
  },

  prependFeatures(this: ConcernHost, base: AnyClass | ConcernHost): boolean | void {
    if (Object.hasOwn(base, "_dependencies")) {
      (base as ConcernHost)._dependencies!.unshift(this);
      return false;
    } else {
      if (isModuleIncluded(base, this)) return false;
      for (const dep of this._dependencies!) prepend(base as AnyClass, dep);
      rbModPrependFeatures(base as AnyClass, this);
      if (Object.hasOwn(this, "ClassMethods")) {
        prepend({ prototype: base }, this.ClassMethods!);
      }
      if (Object.hasOwn(this, "_prependedBlock")) {
        this._prependedBlock!.call(base);
      }
    }
  },

  included(this: object, base: unknown = null, block?: (this: any) => void): void {
    const self = this as ConcernHost;
    if (base == null) {
      if (Object.hasOwn(this, "_includedBlock")) {
        if (
          sourceLocation(self._includedBlock!) !== sourceLocation(block!) ||
          self._includedBlock!.toString() !== block!.toString()
        ) {
          throw new MultipleIncludedBlocks();
        }
      } else {
        sourceLocation(block!);
        Object.defineProperty(this, "_includedBlock", {
          value: block,
          writable: true,
          configurable: true,
        });
      }
    }
  },

  prepended(this: object, base: unknown = null, block?: (this: any) => void): void {
    const self = this as ConcernHost;
    if (base == null) {
      if (Object.hasOwn(this, "_prependedBlock")) {
        if (
          sourceLocation(self._prependedBlock!) !== sourceLocation(block!) ||
          self._prependedBlock!.toString() !== block!.toString()
        ) {
          throw new MultiplePrependBlocks();
        }
      } else {
        sourceLocation(block!);
        Object.defineProperty(this, "_prependedBlock", {
          value: block,
          writable: true,
          configurable: true,
        });
      }
    }
  },

  classMethods(
    this: object,
    classMethodsModuleDefinition: (mod: Record<string, unknown>) => void,
  ): void {
    const self = this as ConcernHost;
    const mod = Object.hasOwn(this, "ClassMethods") ? self.ClassMethods! : (self.ClassMethods = {});
    classMethodsModuleDefinition(mod);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Concern, null, "ActiveSupport::Concern"],
  [() => MultipleIncludedBlocks, null, "ActiveSupport::Concern::MultipleIncludedBlocks"],
  [() => MultiplePrependBlocks, null, "ActiveSupport::Concern::MultiplePrependBlocks"],
]);
