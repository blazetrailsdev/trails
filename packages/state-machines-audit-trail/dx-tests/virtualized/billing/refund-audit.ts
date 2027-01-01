import { Base } from "@blazetrails/activerecord";

export class RefundAudit extends Base {
  static {
    this.attribute("amount", "integer");
  }
}
