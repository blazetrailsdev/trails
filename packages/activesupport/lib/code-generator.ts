import { NameError } from "./core-ext/name-error.js";
import { block as rbBlock, eachValue, fetch } from "@blazetrails/ruby-compat/hash";
import { rbClearMethodCache, rbCModule } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

export type MethodSource = (mod: Record<string, unknown>) => void;

export type ModuleEvalOwner = { moduleEval<R>(block: (mod: Record<string, unknown>) => R): R };

type Owner = ModuleEvalOwner | { prototype: object } | Record<string, unknown>;

export class MethodSet {
  static METHOD_CACHES = new Map<string, Record<string, unknown>>();

  private cache: Record<string, unknown>;
  private sources: MethodSource[] = [];
  private methods = new Map<string, string>();
  private canonicalMethods = new Map<string, boolean>();

  constructor(namespace: string) {
    let cache = MethodSet.METHOD_CACHES.get(namespace);
    if (!cache) {
      cache = {};
      MethodSet.METHOD_CACHES.set(namespace, cache);
    }
    this.cache = cache;
  }

  defineCachedMethod(
    canonicalName: string,
    { as }: { as?: string },
    block: (sources: MethodSource[]) => void,
  ): string {
    as = as ?? canonicalName;

    return fetch(
      this.methods,
      as,
      rbBlock(() => {
        if (
          !Object.hasOwn(this.cache, canonicalName) &&
          !this.canonicalMethods.get(canonicalName)
        ) {
          block(this.sources);
        }
        this.canonicalMethods.set(canonicalName, true);
        this.methods.set(as, canonicalName);
        return canonicalName;
      }),
    ) as string;
  }

  apply(owner: Owner, _path: string, _line: number): void {
    if (this.sources.length !== 0) {
      for (const source of this.sources) source(this.cache);
    }
    this.canonicalMethods.clear();

    /** @perf 9x — PERMANENT */
    const instanceMethods: Array<[string, PropertyDescriptor]> = [];
    for (const [as, canonicalName] of this.methods) {
      const instanceMethod = Object.getOwnPropertyDescriptor(this.cache, canonicalName);
      if (instanceMethod === undefined) {
        throw new NameError(`undefined method '${canonicalName}' for module`, canonicalName);
      }
      instanceMethods.push([as, instanceMethod]);
    }
    const defineMethods = (target: object): void => {
      for (const [as, instanceMethod] of instanceMethods) {
        Object.defineProperty(target, as, instanceMethod);
      }
    };
    if (Object.prototype.isPrototypeOf.call(rbCModule.prototype, owner))
      (owner as ModuleEvalOwner).moduleEval((mod) => defineMethods(mod));
    else if (!("prototype" in owner)) {
      for (const [as, instanceMethod] of instanceMethods) {
        rbModDefineMethod(owner, as, instanceMethod);
      }
    } else defineMethods((owner as { prototype: object }).prototype);
    rbClearMethodCache();
  }
}

export class CodeGenerator {
  static batch<T>(
    owner: Owner | CodeGenerator,
    path: string,
    line: number,
    block: (codeGenerator: CodeGenerator) => T,
  ): T {
    if (owner instanceof CodeGenerator) {
      return block(owner);
    } else {
      const instance = new CodeGenerator(owner, path, line);
      const result = block(instance);
      instance.execute();
      return result;
    }
  }

  private owner: Owner;
  private path: string;
  private line: number;
  private namespaces = new Map<string, MethodSet>();
  private sources: MethodSource[] = [];

  constructor(owner: Owner, path: string, line: number) {
    this.owner = owner;
    this.path = path;
    this.line = line;
  }

  classEval<T>(block: (sources: MethodSource[]) => T): T {
    return block(this.sources);
  }

  defineCachedMethod(
    canonicalName: string,
    { namespace, as }: { namespace: string; as?: string },
    block: (sources: MethodSource[]) => void,
  ): string {
    let methodSet = this.namespaces.get(namespace);
    if (!methodSet) {
      methodSet = new MethodSet(namespace);
      this.namespaces.set(namespace, methodSet);
    }
    return methodSet.defineCachedMethod(canonicalName, { as }, block);
  }

  execute(): void {
    eachValue(this.namespaces, (methodSet) => {
      methodSet.apply(this.owner, this.path, this.line - 1);
    });

    if (this.sources.length !== 0) {
      if (Object.prototype.isPrototypeOf.call(rbCModule.prototype, this.owner)) {
        (this.owner as ModuleEvalOwner).moduleEval((mod) => {
          for (const source of this.sources) source(mod);
        });
      } else {
        if ("prototype" in this.owner) {
          for (const source of this.sources)
            source(this.owner.prototype as Record<string, unknown>);
        } else {
          const mod: Record<string, unknown> = {};
          for (const source of this.sources) source(mod);
          for (const [mid, method] of Object.entries(Object.getOwnPropertyDescriptors(mod))) {
            rbModDefineMethod(this.owner, mid, method);
          }
        }
      }
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => CodeGenerator, null, "ActiveSupport::CodeGenerator"],
  [() => MethodSet, null, "ActiveSupport::CodeGenerator::MethodSet"],
]);
