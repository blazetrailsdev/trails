import { constSet } from "@blazetrails/ruby-compat/include";
import type { CollectionProxy } from "@blazetrails/activerecord";
import { ApplicationRecord } from "../application-record.js";
import { Family as FamilyModule } from "../family.js";

export class Family extends ApplicationRecord {
  declare name: string | null;
  declare "type": string | null;
  declare path_to_stardom: string | null;
  declare parent_id: number | null;
  declare partner_id: number | null;
  declare children: CollectionProxy<Family>;
  declare grandsons: CollectionProxy<Family>;
  declare mentee: Promise<Family | null> | Family | null;
  declare buildMentee: (attributes: Record<string, unknown>) => Promise<Family>;

  static {
    constSet(FamilyModule, "Family", this);
    this.hasPaperTrail();
    this.hasMany("familieLines", { className: "::Family::FamilyLine", foreignKey: "parent_id" });
    this.hasMany("children", { className: "::Family::Family", foreignKey: "parent_id" });
    this.hasMany("grandsons", { through: "familieLines" });
    this.hasOne("mentee", { className: "::Family::Family", foreignKey: "partner_id" });
    this.belongsTo("parent", null, { className: "::Family::Family", optional: true });
    this.belongsTo("mentor", null, {
      className: "::Family::Family",
      foreignKey: "partner_id",
      optional: true,
    });
    this.acceptsNestedAttributesFor("mentee");
    this.acceptsNestedAttributesFor("children");
  }
}
