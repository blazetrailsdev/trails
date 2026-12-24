import { constSet } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "../application-record.js";
import { Family } from "../family.js";

export class FamilyLine extends ApplicationRecord {
  declare parent_id: number | null;
  declare grandson_id: number | null;

  static {
    constSet(Family, "FamilyLine", this);
    this.hasPaperTrail();
    this.belongsTo("parent", null, { className: "::Family::Family", optional: true });
    this.belongsTo("grandson", null, { className: "::Family::Family", optional: true });
  }
}
