import { constSet } from "@blazetrails/ruby-compat/include";
import type { CollectionProxy } from "@blazetrails/activerecord";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Section } from "./section.js";
import { ApplicationRecord } from "./application-record.js";
import type { Quotation } from "./quotation.js";

export class Chapter extends ApplicationRecord {
  declare name: string | null;
  declare sections: CollectionProxy<Section>;
  declare quotations: CollectionProxy<Quotation>;

  static {
    constSet(TopLevel, "Chapter", this);
    this.hasMany("sections", { dependent: "destroy" });
    this.hasMany("paragraphs", { through: "sections" });
    this.hasMany("quotations", { dependent: "destroy" });
    this.hasMany("citations", { through: "quotations" });
    this.hasPaperTrail();
  }
}
