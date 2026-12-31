import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { DuplicateGroup } from "./errors.js";
import { Registry } from "./registry.js";
import { Group } from "./types/group.js";

interface GroupsHost {
  readonly groupsRegistry: Registry<Group>;
}

export const Groups = {
  register(this: GroupsHost, name: string, block?: ConstructorParameters<typeof Group>[1]): Group {
    try {
      const group = new Group(isSymbol(name) ? symbolToS(name) : name, block);
      this.groupsRegistry.add(group.name, group);
      return group;
    } catch (e) {
      if (!(e instanceof Registry.DuplicateKey)) throw e;
      throw new DuplicateGroup(
        `Group ${rbInspect(stringToSym(name))} has already been registered`,
        {
          cause: e,
        },
      );
    }
  },

  /** @missingRailsCall to_set — PERMANENT */
  groups(this: GroupsHost): Set<Group> {
    return new Set(this.groupsRegistry.values());
  },

  /** @missingRailsCall to_set — PERMANENT */
  groupNames(this: GroupsHost): Set<string> {
    return new Set(this.groupsRegistry.keys());
  },

  unregisterGroups(this: GroupsHost): Record<string, Group> {
    return this.groupsRegistry.clear();
  },

  isGroupExists(this: GroupsHost, name: string): boolean {
    return this.groupsRegistry.isKey(name);
  },

  group(this: GroupsHost, name: string): Group {
    return this.groupsRegistry.get(name) ?? new Group(name);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Groups, null, "Flipper::Groups"]]);
