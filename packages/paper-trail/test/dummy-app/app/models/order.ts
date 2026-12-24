import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Order extends ApplicationRecord {
  declare customer_id: number | null;
  declare order_date: string | null;

  static {
    constSet(TopLevel, "Order", this);
    this.belongsTo("customer", null, { touch: "touched_at" });
    this.hasMany("lineItems");
    this.hasPaperTrail();
  }
}
