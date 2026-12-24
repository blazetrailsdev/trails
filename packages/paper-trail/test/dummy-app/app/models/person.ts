import { constSet } from "@blazetrails/ruby-compat/include";
import type { CollectionProxy } from "@blazetrails/activerecord";
import { findZone, TimeZone } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Cat } from "./cat.js";
import type { Authorship } from "./authorship.js";
import type { Book } from "./book.js";
import type { Car } from "./car.js";
import { ApplicationRecord } from "./application-record.js";
import type { Animal } from "./animal.js";
import type { Dog } from "./dog.js";
import type { Bicycle } from "./bicycle.js";
import type { Pet } from "./pet.js";

export class TimeZoneSerializer {
  static dump(zone: TimeZone | null): string | null {
    return zone?.name ?? null;
  }

  static load(value: string | TimeZone | null): TimeZone | null {
    return findZone(value) || null;
  }

  dump(zone: TimeZone | null): string | null {
    return TimeZoneSerializer.dump(zone);
  }

  load(value: string | null): TimeZone | null {
    return TimeZoneSerializer.load(value);
  }
}

export class Person extends ApplicationRecord {
  declare name: string | null;
  declare mentor_id: number | null;
  declare authorships: CollectionProxy<Authorship>;
  declare books: CollectionProxy<Book>;
  declare pets: CollectionProxy<Pet>;
  declare animals: CollectionProxy<Animal>;
  declare dogs: CollectionProxy<Dog>;
  declare cats: CollectionProxy<Cat>;
  declare setCar: (car: Car | null) => Promise<unknown>;
  declare setBicycle: (bicycle: Bicycle | null) => Promise<unknown>;

  static {
    constSet(TopLevel, "Person", this);
    this.hasMany("authorships", { foreignKey: "author_id", dependent: "destroy" });
    this.hasMany("books", { through: "authorships" });
    this.hasMany("pets", { foreignKey: "owner_id", dependent: "destroy" });
    this.hasMany("animals", { through: "pets" });
    this.hasMany("dogs", { className: "Dog", through: "pets", source: "animal" });
    this.hasMany("cats", { className: "Cat", through: "pets", source: "animal" });
    this.hasOne("car", { foreignKey: "owner_id" });
    this.hasOne("bicycle", { foreignKey: "owner_id" });
    this.hasOne("thing");
    this.belongsTo("mentor", null, { className: "Person", optional: true });
    this.hasPaperTrail();
    this.serialize("time_zone", { coder: new TimeZoneSerializer() });
  }

  get time_zone(): TimeZone | null {
    return this.readAttribute("time_zone") as TimeZone | null;
  }

  set time_zone(value: TimeZone | string | null) {
    if (value instanceof TimeZone) {
      this.writeAttribute("time_zone", value);
    } else {
      const zone = findZone(value);
      this.writeAttribute("time_zone", zone);
    }
  }
}
