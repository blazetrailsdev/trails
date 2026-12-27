import { isPlainObject } from "@blazetrails/activesupport";
import { rbCallSuper, rbObjDup } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";

export interface MergeableState {
  matchOn: string[] | null;
  appendsAtPaths: string[];
  prependsAtPaths: string[];
  /** @internal */
  _append: boolean;
  /** @internal */
  _merge: unknown;
  /** @internal */
  _deepMerge: boolean;
}

interface PropMergeableHost extends MergeableState {
  isMerge: typeof isMerge;
  isMergesAtRoot: typeof isMergesAtRoot;
}

export function initializeCopy(this: PropMergeableHost, source: object): void {
  rbCallSuper(this, initializeCopy, source);
  this.appendsAtPaths = rbObjDup(this.appendsAtPaths);
  this.prependsAtPaths = rbObjDup(this.prependsAtPaths);
}

export function isAppendsAtRoot(this: PropMergeableHost): boolean {
  return this._append && this.isMergesAtRoot();
}

export function isPrependsAtRoot(this: PropMergeableHost): boolean {
  return !this._append && this.isMergesAtRoot();
}

export function isMergesAtRoot(this: PropMergeableHost): boolean {
  return (
    rtest(this.isMerge()) && this.appendsAtPaths.length === 0 && this.prependsAtPaths.length === 0
  );
}

export function isMerge(this: PropMergeableHost): unknown {
  return this._merge;
}

export function isDeepMerge(this: PropMergeableHost): boolean {
  return this._deepMerge;
}

/** @internal */
export function append(
  this: PropMergeableHost,
  path: unknown,
  { matchOn = null }: { matchOn?: string | null } = {},
): void {
  if (path === true || path === false) {
    this._append = path;
  } else if (typeof path === "string") {
    this.appendsAtPaths.push(path);
  } else if (Array.isArray(path)) {
    this.appendsAtPaths = [...this.appendsAtPaths, ...(path as string[])];
  } else if (isPlainObject(path)) {
    this.matchOn ??= [];
    for (const [key, value] of Object.entries(path)) {
      this.appendsAtPaths.push(key);
      if (rtest(value)) this.matchOn.push(`${key}.${String(value)}`);
    }
  }

  if (matchOn != null && typeof path === "string") {
    (this.matchOn ??= []).push(`${path}.${matchOn}`);
  }
}

/** @internal */
export function prepend(
  this: PropMergeableHost,
  path: unknown,
  { matchOn = null }: { matchOn?: string | null } = {},
): void {
  if (path === true || path === false) {
    this._append = !path;
  } else if (typeof path === "string") {
    this.prependsAtPaths.push(path);
  } else if (Array.isArray(path)) {
    this.prependsAtPaths = [...this.prependsAtPaths, ...(path as string[])];
  } else if (isPlainObject(path)) {
    this.matchOn ??= [];
    for (const [key, value] of Object.entries(path)) {
      this.prependsAtPaths.push(key);
      if (rtest(value)) this.matchOn.push(`${key}.${String(value)}`);
    }
  }

  if (matchOn != null && typeof path === "string") {
    (this.matchOn ??= []).push(`${path}.${matchOn}`);
  }
}

export const PropMergeable = {
  initializeCopy,
  isAppendsAtRoot,
  isPrependsAtRoot,
  isMergesAtRoot,
  isMerge,
  isDeepMerge,
  append,
  prepend,
};
