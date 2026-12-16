import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pet } from "./pet.js";
import type { Treasure } from "./treasure.js";
import { Base } from "../../lib/base.js";

export class PetTreasure extends Base {
  static {
    this._tableName = "pets_treasures";
    this.belongsTo("pet");
    this.belongsTo("treasure");
  }
}
constSet(TopLevel, "PetTreasure", PetTreasure);
DescendantsTracker.registerSubclass(Base, PetTreasure);
export interface PetTreasure {
  get pet(): Pet | null | Promise<Pet | null>;
  set pet(value: Pet | null);
  get treasure(): Treasure | null | Promise<Treasure | null>;
  set treasure(value: Treasure | null);
}
