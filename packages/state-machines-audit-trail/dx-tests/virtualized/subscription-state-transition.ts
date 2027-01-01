import { Base } from "@blazetrails/activerecord";

export class SubscriptionStateTransition extends Base {
  static {
    this.attribute("event", "string");
  }
}
