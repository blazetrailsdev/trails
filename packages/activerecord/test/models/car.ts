import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import type { Relation } from "../../lib/relation.js";
import type { Bulb } from "./bulb.js";
import type { Engine } from "./engine.js";
import type { FailedBulb } from "./bulb.js";
import type { FunkyBulb } from "./bulb.js";
import type { Person } from "./person.js";
import type { PriceEstimate } from "./price-estimate.js";
import type { Tire } from "./tire.js";
import type { Wheel } from "./wheel.js";
import { Base } from "../../lib/base.js";
import { Rollback } from "../../lib/errors.js";
import { Time as RubyTime } from "@blazetrails/date";
import "./person.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Car extends Base {
  declare bulbs: AssociationProxy<Bulb>;
  declare allBulbs: AssociationProxy<Bulb>;
  declare allBulbs2: AssociationProxy<Bulb>;
  declare otherBulbs: AssociationProxy<Bulb>;
  declare oldBulbs: AssociationProxy<Bulb>;
  declare funkyBulbs: AssociationProxy<FunkyBulb>;
  declare failedBulbs: AssociationProxy<FailedBulb>;
  declare fooBulbs: AssociationProxy<Bulb>;
  declare awesomeBulbs: AssociationProxy<Bulb>;
  declare tires: AssociationProxy<Tire>;
  declare engines: AssociationProxy<Engine>;
  declare wheels: AssociationProxy<Wheel>;
  declare priceEstimates: AssociationProxy<PriceEstimate>;
  declare static inclTires: () => Relation<Car>;
  declare static inclEngines: () => Relation<Car>;
  declare static orderUsingNewStyle: () => Relation<Car>;
  declare wheels_owned_at: RubyTime | Temporal.PlainDateTime;
  declare bulbs_count: number;
  declare created_at: RubyTime | Temporal.PlainDateTime;
  declare custom_tires_count: number;
  declare engines_count: number;
  declare lock_version: number;
  declare name: string;
  declare person_id: number;
  declare updated_at: RubyTime | Temporal.PlainDateTime;
  declare wheels_count: number;

  static {
    this.belongsTo("person", { counterCache: true });
    this.hasMany("bulbs");
    this.hasMany(
      "allBulbs",
      function () {
        return this.unscope({ ":where": "name" });
      },
      { className: "Bulb" },
    );
    this.hasMany(
      "allBulbs2",
      function () {
        return this.unscope(":where");
      },
      { className: "Bulb" },
    );
    this.hasMany(
      "otherBulbs",
      function () {
        return this.unscope({ ":where": "name" }).where({ name: "other" });
      },
      {
        className: "Bulb",
      },
    );
    this.hasMany(
      "oldBulbs",
      function () {
        return this.rewhere({ name: "old" });
      },
      { className: "Bulb" },
    );
    this.hasMany("funkyBulbs", { className: "FunkyBulb", dependent: "destroy" });
    this.hasMany("failedBulbs", { className: "FailedBulb", dependent: "destroy" });
    this.hasMany(
      "fooBulbs",
      function () {
        return this.where({ name: "foo" });
      },
      { className: "Bulb" },
    );
    this.hasMany(
      "awesomeBulbs",
      function () {
        return this.awesome();
      },
      { className: "Bulb" },
    );

    this.hasOne("bulb");

    this.hasMany("tires", { counterCache: "custom_tires_count" });
    this.hasMany("engines", { dependent: "destroy", inverseOf: "myCar" });
    this.hasMany("wheels", { as: "wheelable", dependent: "destroy" });

    this.hasMany("priceEstimates", { as: "estimateOf" });

    this.scope("inclTires", function () {
      return this.includes(":tires");
    });
    this.scope("inclEngines", function () {
      return this.includes(":engines");
    });
    this.scope("orderUsingNewStyle", function () {
      return this.order("name asc");
    });

    this.attribute("wheels_owned_at", "datetime", { default: () => RubyTime.now() });
  }
}
constSet(TopLevel, "Car", Car);
DescendantsTracker.registerSubclass(Base, Car);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Car {
  get person(): Person | null | Promise<Person | null>;
  set person(value: Person | null);
  get bulb(): Bulb | null | Promise<Bulb | null>;
  set bulb(value: Bulb | null);
}

export class CoolCar extends Car {
  static {
    this.defaultScope(function () {
      return this.order("name desc");
    });
  }
}
constSet(TopLevel, "CoolCar", CoolCar);
DescendantsTracker.registerSubclass(Car, CoolCar);

export class FastCar extends Car {
  static {
    this.defaultScope(function () {
      return this.order("name desc");
    });
  }
}
constSet(TopLevel, "FastCar", FastCar);
DescendantsTracker.registerSubclass(Car, FastCar);

export class BrokenCar extends Car {
  static {
    this.afterSave(function () {
      throw new Rollback();
    });
  }
}
constSet(TopLevel, "BrokenCar", BrokenCar);
DescendantsTracker.registerSubclass(Car, BrokenCar);
