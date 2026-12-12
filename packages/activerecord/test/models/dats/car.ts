import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import type { AssociationProxy } from "../../../lib/associations/collection-proxy.js";
import { DATS } from "./namespace.js";
import type { DATSBulb } from "./bulb.js";
import type { DATSTire } from "./tire.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DATSCar extends Base {
  declare tires: AssociationProxy<DATSTire>;
  declare deprecatedTires: AssociationProxy<DATSTire>;

  static {
    constSet(DATS, "Car", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.lockOptimistically = false;

    this.hasMany("tires", { className: "DATS::Tire", dependent: "destroy" });
    this.hasMany("deprecatedTires", {
      className: "DATS::Tire",
      dependent: "destroy",
      deprecated: true,
    });

    this.acceptsNestedAttributesFor("tires", "deprecatedTires");

    this.hasOne("bulb", { className: "DATS::Bulb", dependent: "destroy" });
    this.hasOne("deprecatedBulb", {
      className: "DATS::Bulb",
      dependent: "destroy",
      deprecated: true,
    });

    this.acceptsNestedAttributesFor("bulb", "deprecatedBulb");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DATSCar {
  get bulb(): DATSBulb | null | Promise<DATSBulb | null>;
  set bulb(value: DATSBulb | null);
  get deprecatedBulb(): DATSBulb | null | Promise<DATSBulb | null>;
  set deprecatedBulb(value: DATSBulb | null);
}
