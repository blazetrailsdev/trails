import { Concern, dasherize, extend } from "@blazetrails/activesupport";
import { rbClassSuperclass } from "@blazetrails/ruby-compat/object";
import { LookupContext } from "./lookup-context.js";
import { PathRegistry } from "./path-registry.js";
import { PathSet } from "./path-set.js";
import { ActionView } from "./namespaces.js";
import type { PathSetResolver } from "./path-set.js";

export type ViewPathsInput =
  | PathSet
  | string
  | PathSetResolver
  | ReadonlyArray<string | PathSetResolver>;

type DetailValue = ReadonlyArray<string | symbol>;

const EMPTY_VIEW_PATHS = new PathSet();

export interface ViewPathsClass {
  new (...args: unknown[]): unknown;
  readonly name: string;
  isAbstract(): boolean;
  controllerPath(): string;
  /** @internal */
  _prefixes(): string[];
  /** @internal */
  _buildViewPaths(paths: ViewPathsInput): PathSet;
  /** @internal */
  localPrefixes(): string[];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _prefixesMemo?: string[];
}

export class ClassMethods {
  static _viewPaths(this: ViewPathsClass): PathSet;
  static _viewPaths(this: ViewPathsClass, paths: PathSet): void;
  static _viewPaths(this: ViewPathsClass, paths?: PathSet): PathSet | void {
    if (paths === undefined) {
      return PathRegistry.getViewPaths(this) ?? EMPTY_VIEW_PATHS;
    }
    PathRegistry.setViewPaths(this, paths);
  }

  /** @internal */
  static _prefixes(this: ViewPathsClass): string[] {
    if (Object.hasOwn(this, "_prefixesMemo")) return this._prefixesMemo!;
    const superclass = rbClassSuperclass(this) as ViewPathsClass;
    if (superclass.isAbstract()) return this.localPrefixes();

    return (this._prefixesMemo = [...this.localPrefixes(), ...superclass._prefixes()]);
  }

  /** @internal */
  static _buildViewPaths(this: ViewPathsClass, paths: ViewPathsInput): PathSet {
    if (paths instanceof PathSet) return paths;

    paths = PathRegistry.castFileSystemResolvers(
      Array.isArray(paths)
        ? [...(paths as ReadonlyArray<string | PathSetResolver>)]
        : [paths as string | PathSetResolver],
    );
    return new PathSet(paths);
  }

  static appendViewPath(this: ViewPathsClass, path: ViewPathsInput): void {
    writeInternalViewPaths.call(
      this,
      ClassMethods.viewPaths.call(this).plus(ClassMethods._buildViewPaths.call(this, path)),
    );
  }

  static prependViewPath(this: ViewPathsClass, path: ViewPathsInput): void {
    writeInternalViewPaths.call(
      this,
      ClassMethods._buildViewPaths.call(this, path).plus(ClassMethods.viewPaths.call(this)),
    );
  }

  static viewPaths(this: ViewPathsClass, paths: ViewPathsInput): void;
  static viewPaths(this: ViewPathsClass): PathSet;
  static viewPaths(this: ViewPathsClass, paths?: ViewPathsInput): PathSet | void {
    if (paths === undefined) return readInternalViewPaths.call(this);
    writeInternalViewPaths.call(this, ClassMethods._buildViewPaths.call(this, paths));
  }

  /**
   * @inventedArm dasherize — PERMANENT
   * @internal
   */
  static localPrefixes(this: ViewPathsClass): string[] {
    return [dasherize(this.controllerPath())];
  }
}

const readInternalViewPaths: (this: ViewPathsClass) => PathSet = ClassMethods._viewPaths;
const writeInternalViewPaths: (this: ViewPathsClass, paths: PathSet) => void =
  ClassMethods._viewPaths;

/** @internal */
export function _prefixes(this: ViewPaths): string[] {
  return this.constructor._prefixes();
}

/**
 * @missingRailsName _viewPaths — PERMANENT
 * @missingRailsName _prefixes — PERMANENT
 */
export function lookupContext(this: ViewPaths): LookupContext {
  this._lookupContext ??= new LookupContext(
    readInternalViewPaths.call(this.constructor),
    detailsForLookup.call(this),
    _prefixes.call(this),
  );
  return this._lookupContext;
}

export function detailsForLookup(this: ViewPaths): Record<string, DetailValue> {
  return {};
}

export function appendViewPath(this: ViewPaths, path: ViewPathsInput): void {
  lookupContext.call(this).appendViewPaths(this.constructor._buildViewPaths(path));
}

export function prependViewPath(this: ViewPaths, path: ViewPathsInput): void {
  lookupContext.call(this).prependViewPaths(this.constructor._buildViewPaths(path));
}

export function templateExists(
  this: ViewPaths,
  name: string,
  prefixes: ReadonlyArray<string> = [],
  partial = false,
  keys: ReadonlyArray<string> = [],
  options: Record<string, DetailValue> = {},
): boolean {
  return lookupContext.call(this).isExists(name, prefixes, partial, keys, options);
}

export function isAnyTemplates(
  this: ViewPaths,
  name: string,
  prefixes: ReadonlyArray<string> = [],
  partial = false,
): boolean {
  return lookupContext.call(this).isAny(name, prefixes, partial);
}

export function viewPaths(this: ViewPaths): PathSet {
  return lookupContext.call(this).viewPaths;
}

export function formats(this: ViewPaths): DetailValue {
  return lookupContext.call(this).formats;
}

export function setFormats(this: ViewPaths, values: DetailValue | null): void {
  lookupContext.call(this).formats = values;
}

export function locale(this: ViewPaths): string | null {
  return lookupContext.call(this).locale;
}

export function setLocale(this: ViewPaths, value: string | null): void {
  lookupContext.call(this).locale = value;
}

export class ViewPaths {
  static ClassMethods = ClassMethods;
  /** @noRailsEquivalent PERMANENT */
  declare ["constructor"]: ViewPathsClass;
  /** @internal */
  declare _lookupContext?: LookupContext;
}

Object.defineProperties(ViewPaths.prototype, {
  viewPaths: { get: viewPaths, configurable: true },
  formats: { get: formats, set: setFormats, configurable: true },
  locale: { get: locale, set: setLocale, configurable: true },
  lookupContext: { get: lookupContext, configurable: true },
});
Object.assign(ViewPaths.prototype, {
  templateExists,
  isAnyTemplates,
  _prefixes,
  detailsForLookup,
  appendViewPath,
  prependViewPath,
});
extend(ViewPaths, Concern);
Concern.included.call(ViewPaths, null, function (this: ViewPathsClass) {
  PathRegistry.setViewPaths(this, new PathSet());
});
ActionView.ViewPaths = ViewPaths;
