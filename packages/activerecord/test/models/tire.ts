import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Car } from "./car.js";
import { Base } from "../../lib/base.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Tire extends Base {
  declare car_id: number;

  static {
    this.belongsTo("car", { counterCache: { active: true, column: "custom_tires_count" } });
  }

  static customFind(id: number) {
    return this.find(id);
  }

  static customFindBy(args: Record<string, unknown>) {
    return this.findBy(args);
  }
}
constSet(TopLevel, "Tire", Tire);
DescendantsTracker.registerSubclass(Base, Tire);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Tire {
  get car(): Car | null | Promise<Car | null>;
  set car(value: Car | null);
}
