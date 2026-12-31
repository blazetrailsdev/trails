import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  nameErrMesgReceiver,
  rbFSend,
  rbInspect,
  rbModName,
  rbObjClass,
  rbObjRespondTo,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import type { Set } from "@blazetrails/ruby-compat/set";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import type { DSL } from "./dsl.js";
import type { NamedConfiguration } from "./named-configuration.js";
import type { Group } from "./types/group.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `method_missing` forwards to the DSL; the class/interface merge surfaces it. */
export interface NamedProxy extends Omit<DSL, "memoize" | "claimInstanceOwner"> {}

export class NamedProxy {
  readonly name: string;

  constructor(name: string) {
    this.name = name;
  }

  get instance(): DSL {
    return TopLevel.Flipper!.namedInstance(this.name);
  }

  register(...args: Parameters<NamedConfiguration["register"]>): Group {
    return this.configuration.register(...args);
  }

  groups(): Set<Group> {
    return this.configuration.groups();
  }

  groupNames(): Set<string> {
    return this.configuration.groupNames();
  }

  isGroupExists(name: string): boolean {
    return this.configuration.isGroupExists(name);
  }

  group(name: string): Group {
    return this.configuration.group(name);
  }

  unregisterGroups(): Record<string, Group> {
    return this.configuration.unregisterGroups();
  }

  inspect(): string {
    return `#<${rbModName(rbObjClass(this))} name=${rbInspect(stringToSym(this.name))}>`;
  }

  respondToMissing(methodName: string, _includePrivate: boolean = false): boolean {
    if (methodName === "call") return false;

    return rbObjRespondTo(this.instance, methodName);
  }

  /** @noRailsEquivalent PERMANENT */
  set memoize(value: boolean) {
    this.instance.memoize = value;
  }

  /** @internal */
  private get configuration(): NamedConfiguration {
    return TopLevel.Flipper!.namedConfiguration(this.name);
  }

  methodMissing(methodName: string, ...args: unknown[] | [...unknown[], () => unknown]): unknown {
    const target = this.instance;
    if (!rbObjRespondTo(target, methodName)) {
      throw new NoMethodError(
        `undefined method '${methodName}' for ${nameErrMesgReceiver(this)}`,
        methodName,
        args,
        false,
        { receiver: this },
      );
    }

    return rbFSend(target, methodName, ...args);
  }
}

methodMissingPrototype(NamedProxy, { delegate: (receiver) => receiver.instance });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NamedProxy, null, "Flipper::NamedProxy"]]);
