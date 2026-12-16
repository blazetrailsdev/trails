import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Molecule } from "./molecule.js";
import { Base } from "../../lib/base.js";

export class Electron extends Base {
  declare molecule_id: number;
  declare name: string;

  static {
    this.belongsTo("molecule");

    this.validatesPresenceOf("name");
  }
}
constSet(TopLevel, "Electron", Electron);
DescendantsTracker.registerSubclass(Base, Electron);
export interface Electron {
  get molecule(): Molecule | null | Promise<Molecule | null>;
  set molecule(value: Molecule | null);
}
