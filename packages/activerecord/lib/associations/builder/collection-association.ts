import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { assigningSynchronously } from "@blazetrails/activemodel";
import { camelize, classAttribute, kernelArray, singularize } from "@blazetrails/activesupport";
import {
  Association,
  type AssociationInstanceHost,
  type AssociationProxyLike,
} from "./association.js";
import { Builder } from "../../namespaces.js";

/** @noRailsEquivalent CONVERGEABLE retire-ids-name-helper-constructor-dispatch */
export function idsName(name: string): string {
  return `${singularize(name)}Ids`;
}

interface SyncAssignmentHost {
  association(name: string): AssociationProxyLike & {
    syncWrite(value: unknown): void;
    syncIdsWrite(value: unknown): void;
  };
  deprecatedAssociationsApiGuard(association: AssociationProxyLike, methodName: string): void;
  [assigningSynchronously]?: boolean;
}

const CALLBACKS = ["beforeAdd", "afterAdd", "beforeRemove", "afterRemove"] as const;

export class CollectionAssociation extends Association {
  /** @internal */
  protected static override validOptions(options: Record<string, unknown>): string[] {
    return [
      ...super.validOptions(options),
      "className",
      "beforeAdd",
      "afterAdd",
      "beforeRemove",
      "afterRemove",
      "extend",
    ];
  }

  static override defineCallbacks(model: any, reflection: any): void {
    super.defineCallbacks(model, reflection);
    const name = reflection.name;
    const options = reflection.options;
    for (const callbackName of CALLBACKS) {
      this.defineCallback(model, callbackName, name, options);
    }
  }

  /** @internal */
  protected static override defineExtensions(
    model: any,
    name: string,
    block?: (mod: Record<string, unknown>) => void,
  ): Record<string, unknown> | undefined {
    if (block) {
      const extensionModuleName = `${camelize(name)}AssociationExtension`;
      const extension: Record<string, unknown> = {};
      block(extension);
      constSet(model, extensionModuleName, extension);
      return extension;
    }
    return undefined;
  }

  /** @internal */
  protected static defineCallback(
    model: any,
    callbackName: string,
    name: string,
    options: Record<string, unknown>,
  ): void {
    const fullCallbackName = `${callbackName}For${name.charAt(0).toUpperCase()}${name.slice(1)}`;

    const callbackValues = kernelArray(options[callbackName]);
    const methodDefined = rbObjRespondTo(model, fullCallbackName);

    if (callbackValues.length === 0 && !methodDefined) return;

    if (!methodDefined) {
      classAttribute.call(model, fullCallbackName, {
        instanceAccessor: false,
        instancePredicate: false,
      });
    }

    const callbacks = callbackValues.map((callback: any) => {
      if (typeof callback === "string") {
        return (_method: string, owner: any, record: any) => owner[callback](record);
      } else if (typeof callback === "function") {
        return (_method: string, owner: any, record: any) => callback(owner, record);
      } else {
        return (method: string, owner: any, record: any) => callback[method](owner, record);
      }
    });
    model[fullCallbackName] = callbacks;
  }

  /** @internal */
  protected static override defineReaders(mixin: object, name: string): void {
    super.defineReaders(mixin, name);

    rbModDefineMethod(mixin, idsName(name), {
      get(this: AssociationInstanceHost) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, idsName(name));
        return association.idsReader();
      },
    });
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  protected static override defineWriters(mixin: object, name: string): void {
    super.defineWriters(mixin, name);

    rbModDefineMethod(
      mixin,
      `${idsName(name)}=`,
      function (this: SyncAssignmentHost, value: unknown) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, `${idsName(name)}=`);
        if (this[assigningSynchronously]) {
          return association.syncIdsWrite(value);
        }
        return association.idsWriter(value);
      },
    );
  }
}

Builder.CollectionAssociation = CollectionAssociation;
