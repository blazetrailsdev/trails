import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class LineItem extends ApplicationRecord {
  declare order_id: number | null;
  declare product: string | null;

  static {
    constSet(TopLevel, "LineItem", this);
    this.belongsTo("order", null, { dependent: "destroy" });
    this.hasPaperTrail();
  }
}
