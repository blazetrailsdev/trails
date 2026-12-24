import { camelize, demodulize, safeConstantize, underscore } from "@blazetrails/activesupport";
import {
  rbCClass,
  rbInspect,
  rbObjAsString,
  rbObjClass,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { NotDefinedError } from "./error.js";

/** @noRailsEquivalent PERMANENT */
export type PolicyClass = new (user: never, record: never) => object;

/** @noRailsEquivalent PERMANENT */
export type ScopeClass = new (user: never, scope: never) => { resolve(): unknown };

export class PolicyFinder {
  static readonly SUFFIX = "Policy";

  readonly object: unknown;

  constructor(object: unknown) {
    this.object = object;
  }

  scope(): ScopeClass | null {
    return safeConstantize(`${rbObjAsString(this.policy())}::Scope`) as ScopeClass | null;
  }

  policy(): PolicyClass | null {
    const klass = this.find(this.object);
    return (typeof klass === "string" ? safeConstantize(klass) : klass) as PolicyClass | null;
  }

  scopeBang(): ScopeClass {
    const scope = this.scope();
    if (scope == null) {
      throw new NotDefinedError(
        `unable to find scope \`${rbObjAsString(this.find(this.object))}::Scope\` for \`${rbInspect(this.object)}\``,
      );
    }
    return scope;
  }

  policyBang(): PolicyClass {
    const policy = this.policy();
    if (policy == null) {
      throw new NotDefinedError(
        `unable to find policy \`${rbObjAsString(this.find(this.object))}\` for \`${rbInspect(this.object)}\``,
      );
    }
    return policy;
  }

  paramKey(): string {
    const model: unknown = Array.isArray(this.object) ? (this.object.at(-1) ?? null) : this.object;

    if (rbObjRespondTo(model, "modelName")) {
      return rbObjAsString((model as { modelName: { paramKey: unknown } }).modelName.paramKey);
    } else if (rbObjClass(model) === rbCClass) {
      return underscore(demodulize(rbObjAsString(model)));
    } else {
      return underscore(demodulize(rbObjAsString(rbObjClass(model))));
    }
  }

  /** @internal */
  private find(subject: unknown): unknown {
    if (Array.isArray(subject)) {
      const modules = [...(subject as unknown[])];
      const last = modules.pop();
      const context = modules.map((x) => rbObjAsString(this.findClassName(x))).join("::");
      return [context, rbObjAsString(this.find(last))].join("::");
    } else if (rbObjRespondTo(subject, "policyClass")) {
      return (subject as { policyClass: unknown }).policyClass;
    } else if (rbObjRespondTo(rbObjClass(subject), "policyClass")) {
      return (rbObjClass(subject) as unknown as { policyClass: unknown }).policyClass;
    } else {
      const klass = this.findClassName(subject);
      return `${rbObjAsString(klass)}${PolicyFinder.SUFFIX}`;
    }
  }

  /** @internal */
  private findClassName(subject: unknown): unknown {
    if (rbObjRespondTo(subject, "modelName")) {
      return (subject as { modelName: unknown }).modelName;
    } else if (rbObjRespondTo(rbObjClass(subject), "modelName")) {
      return (rbObjClass(subject) as unknown as { modelName: unknown }).modelName;
    } else if (rbObjClass(subject) === rbCClass) {
      return subject;
    } else if (isSymbol(subject)) {
      return camelize(symbolToS(subject));
    } else {
      return rbObjClass(subject);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PolicyFinder, null, "Pundit::PolicyFinder"]]);
