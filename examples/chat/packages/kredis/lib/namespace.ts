import { classModule } from "@blazetrails/ruby-compat/include";
import { Thread } from "@blazetrails/ruby-compat/thread";

export class Namespace {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare globalNamespace: string | null | undefined;

  get namespace(): string | null {
    if (this.globalNamespace != null) {
      const value = this.threadNamespace;
      if (value != null) {
        return `${this.globalNamespace}:${value}`;
      } else {
        return this.globalNamespace;
      }
    } else {
      return this.threadNamespace;
    }
  }

  set namespace(value: string | null) {
    this.threadNamespace = value;
  }

  get threadNamespace(): string | null {
    return Thread.current().get("kredis_thread_namespace") as string | null;
  }

  set threadNamespace(value: string | null) {
    Thread.current().set("kredis_thread_namespace", value);
  }

  namespacedKey(key: string): string {
    return this.namespace != null ? `${this.namespace}:${key}` : key;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Namespace, null, "Kredis::Namespace"]]);
