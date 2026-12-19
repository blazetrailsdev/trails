import {
  rbModAncestors,
  rbModInstanceMethod,
  rbObjIsKindOf,
} from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Options, Strategy } from "../strategy.js";

type Fetcher = (this: object, context: object) => unknown;

/** @noRailsEquivalent PERMANENT */
export interface ClassMethodsHost {
  prototype: object;
  /** @internal */
  _defaultDispatch?: boolean;
  /** @internal */
  _defaultOptions?: Options;
  /** @internal */
  _args?: unknown[];
  uidProc?: Fetcher | null;
  infoProc?: Fetcher | null;
  extraProc?: Fetcher | null;
  credentialsProc?: Fetcher | null;
  defaultOptions(): Options;
  option(name: string, value?: unknown): unknown;
  isDefaultDispatch(): boolean;
  args(args?: unknown): unknown[] | undefined;
  uid(block?: Fetcher): Fetcher | null;
  info(block?: Fetcher): Fetcher | null;
  extra(block?: Fetcher): Fetcher | null;
  credentials(block?: Fetcher): Fetcher | null;
  uidStack(context: object): Promise<unknown[]>;
  infoStack(context: object): Promise<unknown[]>;
  extraStack(context: object): Promise<unknown[]>;
  credentialsStack(context: object): Promise<unknown[]>;
  compileStack(ancestors: object[], method: FetcherName, context: object): Promise<unknown[]>;
}

type FetcherName = "uid" | "info" | "extra" | "credentials";

const DISPATCH_METHODS = [
  "callBang",
  "phaseCall",
  "isOptionsCall",
  "isRequestCall",
  "isOnAuthPath",
];

export const ClassMethods = {
  isDefaultDispatch(this: ClassMethodsHost): boolean {
    if (Object.hasOwn(this, "_defaultDispatch")) return this._defaultDispatch!;

    return (this._defaultDispatch = DISPATCH_METHODS.every((m) =>
      rbModAncestors(Strategy).includes(rbModInstanceMethod(this, m).owner),
    ));
  },

  defaultOptions(this: ClassMethodsHost): Options {
    if (!Object.hasOwn(this, "_defaultOptions")) this._defaultOptions = undefined;
    return (this._defaultOptions ??= (() => {
      const parent = Object.getPrototypeOf(this) as ClassMethodsHost;
      return new Options(rbObjIsKindOf(parent, ClassMethods) ? parent.defaultOptions() : null);
    })());
  },

  configure(
    this: ClassMethodsHost,
    options: Record<string, unknown> | null = null,
    block?: (options: Options) => unknown,
  ): unknown {
    if (block != null) {
      return block(this.defaultOptions());
    } else {
      return this.defaultOptions().deepMergeBang(options ?? {});
    }
  },

  option(this: ClassMethodsHost, name: string, value: unknown = null): unknown {
    this.defaultOptions().set(name, value);
    return value;
  },

  args(this: ClassMethodsHost, args: unknown = null): unknown[] | undefined {
    if (rtest(args)) {
      this._args = Array.isArray(args) ? args : [args];
      return;
    }
    if (Object.hasOwn(this, "_args")) return this._args;

    const parent = Object.getPrototypeOf(this) as ClassMethodsHost;
    return rbObjIsKindOf(parent, ClassMethods) ? parent.args() : [];
  },

  uid(this: ClassMethodsHost, block?: Fetcher): Fetcher | null {
    if (block == null) return Object.hasOwn(this, "uidProc") ? this.uidProc! : null;
    return (this.uidProc = block);
  },

  uidStack(this: ClassMethodsHost, context: object): Promise<unknown[]> {
    const ancestors = rbModAncestors(this);
    return this.compileStack(ancestors, "uid", context);
  },

  info(this: ClassMethodsHost, block?: Fetcher): Fetcher | null {
    if (block == null) return Object.hasOwn(this, "infoProc") ? this.infoProc! : null;
    return (this.infoProc = block);
  },

  infoStack(this: ClassMethodsHost, context: object): Promise<unknown[]> {
    const ancestors = rbModAncestors(this);
    return this.compileStack(ancestors, "info", context);
  },

  extra(this: ClassMethodsHost, block?: Fetcher): Fetcher | null {
    if (block == null) return Object.hasOwn(this, "extraProc") ? this.extraProc! : null;
    return (this.extraProc = block);
  },

  extraStack(this: ClassMethodsHost, context: object): Promise<unknown[]> {
    const ancestors = rbModAncestors(this);
    return this.compileStack(ancestors, "extra", context);
  },

  credentials(this: ClassMethodsHost, block?: Fetcher): Fetcher | null {
    if (block == null) return Object.hasOwn(this, "credentialsProc") ? this.credentialsProc! : null;
    return (this.credentialsProc = block);
  },

  credentialsStack(this: ClassMethodsHost, context: object): Promise<unknown[]> {
    const ancestors = rbModAncestors(this);
    return this.compileStack(ancestors, "credentials", context);
  },

  async compileStack(
    ancestors: object[],
    method: FetcherName,
    context: object,
  ): Promise<unknown[]> {
    const stack: unknown[] = [];
    for (const ancestor of ancestors) {
      if (!rbObjIsKindOf(ancestor, ClassMethods)) continue;
      const block = (ancestor as ClassMethodsHost)[method]();
      if (block != null) stack.push(await block.call(context, context));
    }
    return stack.reverse();
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ClassMethods, null, "OmniAuth::Strategy::ClassMethods"]]);
