import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import {
  gemVersion,
  useYamlUnsafeLoad,
  yamlColumnPermittedClasses as activeRecordYamlColumnPermittedClasses,
} from "@blazetrails/activerecord";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { YAML as RubyYAML } from "@blazetrails/ruby-compat/yaml";
import type { Attribute, Nodes } from "@blazetrails/arel";

export const YAML = {
  load(string: string | null): unknown {
    if (isUseSafeLoad()) {
      return RubyYAML.safeLoad(string as string, {
        permittedClasses: yamlColumnPermittedClasses(),
        aliases: true,
      });
    } else {
      return RubyYAML.unsafeLoad(string as string);
    }
  },

  dump(object: unknown): string {
    if (object instanceof HashWithIndifferentAccess) object = object.toHash();
    return RubyYAML.dump(object);
  },

  whereObjectCondition(arelField: Attribute, field: string, value: unknown): Nodes.Node {
    return arelField.matches(`%\n${field}: ${rbObjAsString(value)}\n%`);
  },
};

/** @internal */
function isUseSafeLoad(): boolean {
  if (gemVersion().compare(new Gem.Version("7.0.3.1"))! >= 0) {
    return !useYamlUnsafeLoad();
  } else {
    return false;
  }
}

/** @internal */
function yamlColumnPermittedClasses(): unknown[] {
  return activeRecordYamlColumnPermittedClasses();
}
