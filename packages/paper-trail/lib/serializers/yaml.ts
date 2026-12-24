import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import {
  ActiveRecord,
  Base,
  gemVersion,
  useYamlUnsafeLoad,
  yamlColumnPermittedClasses as activeRecordYamlColumnPermittedClasses,
} from "@blazetrails/activerecord";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { YAML as RubyYAML } from "@blazetrails/ruby-compat/yaml";
import type { Attribute, Nodes } from "@blazetrails/arel";

type YamlConfiguration = {
  useYamlUnsafeLoad: boolean;
  yamlColumnPermittedClasses: unknown[];
};

export const YAML = {
  load(string: string | null): unknown {
    if (isUseSafeLoad()) {
      return RubyYAML.safeLoad(string as string, {
        permittedClasses: yamlColumnPermittedClasses(),
        aliases: true,
      });
    } else if (rbObjRespondTo(RubyYAML, "unsafeLoad")) {
      return RubyYAML.unsafeLoad(string as string);
    } else {
      return RubyYAML.load(string as string);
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
    return !rbObjRespondTo(ActiveRecord, "useYamlUnsafeLoad") || !useYamlUnsafeLoad();
  } else if (rbObjRespondTo(Base, "useYamlUnsafeLoad")) {
    return !(Base as unknown as YamlConfiguration).useYamlUnsafeLoad;
  } else {
    return false;
  }
}

/** @internal */
function yamlColumnPermittedClasses(): unknown[] {
  if (rbObjRespondTo(ActiveRecord, "yamlColumnPermittedClasses")) {
    return activeRecordYamlColumnPermittedClasses();
  } else if (rbObjRespondTo(Base, "yamlColumnPermittedClasses")) {
    return (Base as unknown as YamlConfiguration).yamlColumnPermittedClasses;
  } else {
    return [];
  }
}
