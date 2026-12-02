import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbClassSuperclass, rbModName } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";

import { Nokogiri } from "./namespaces.js";

export const ClassResolver = {
  VALID_NAMESPACES: new Set(["HTML", "HTML4", "HTML5", "XML", "SAX"]),

  relatedClass(this: object, className: string): unknown {
    let klass: unknown = null;
    let inspecting: object | null = this.constructor;

    while (inspecting != null) {
      const namespacePath = rbModName(inspecting)!.split("::").slice(0, -1);
      inspecting = rbClassSuperclass(inspecting);

      if (!ClassResolver.VALID_NAMESPACES.has(namespacePath.at(-1)!)) continue;

      namespacePath.push(className);
      const relatedClassName = namespacePath.join("::");
      try {
        klass = constGet(Object, relatedClassName);
      } catch (error) {
        if (!(error instanceof NameError)) throw error;
        klass = null;
      }
      if (klass != null && klass !== false) break;
    }
    return klass;
  },
};

Nokogiri.ClassResolver = ClassResolver;
