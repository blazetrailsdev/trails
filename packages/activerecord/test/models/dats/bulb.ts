import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { DATS } from "./namespace.js";
import type { DATSCar } from "./car.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSBulb extends Base {
  static {
    constSet(DATS, "Bulb", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.belongsTo("car", { className: "DATS::Car", dependent: "destroy", touch: true });
    this.belongsTo("deprecatedCar", {
      className: "DATS::Car",
      foreignKey: "car_id",
      dependent: "destroy",
      touch: true,
      deprecated: true,
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DATSBulb {
  get car(): DATSCar | null | Promise<DATSCar | null>;
  set car(value: DATSCar | null);
  get deprecatedCar(): DATSCar | null | Promise<DATSCar | null>;
  set deprecatedCar(value: DATSCar | null);
}
