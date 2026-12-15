import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { DATS } from "./namespace.js";
import type { DATSCar } from "./car.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSBulb extends Base {
  declare name: string | null;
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
  setCar(value: DATSCar | null): Promise<unknown>;
  reloadCar(): Promise<DATSCar | null>;
  resetCar(): void;
  buildCar(attributes?: Record<string, unknown>): DATSCar;
  createCar(attributes?: Record<string, unknown>): Promise<DATSCar>;
  createCarBang(attributes?: Record<string, unknown>): Promise<DATSCar>;
  setDeprecatedCar(value: DATSCar | null): Promise<unknown>;
  reloadDeprecatedCar(): Promise<DATSCar | null>;
  resetDeprecatedCar(): void;
  buildDeprecatedCar(attributes?: Record<string, unknown>): DATSCar;
  createDeprecatedCar(attributes?: Record<string, unknown>): Promise<DATSCar>;
  createDeprecatedCarBang(attributes?: Record<string, unknown>): Promise<DATSCar>;
  carChanged(): boolean;
  deprecatedCarChanged(): boolean;
  carPreviouslyChanged(): boolean;
  deprecatedCarPreviouslyChanged(): boolean;
}
