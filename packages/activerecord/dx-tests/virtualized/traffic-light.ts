import { Base } from "@blazetrails/activerecord";

export class SignalRecord extends Base {
  static {
    this.abstractClass = true;
    this.attribute("nick", "string");
    this.attribute("rank", "integer");
    this.attribute("state", "integer");
    this.aliasAttribute("handle", "nick");
    this.scope("recent", function () {
      return this.order("state");
    });
  }

  static inState(state: number) {
    return this.where({ state });
  }

  protected stamp(): number {
    return this.state;
  }
}

export class TrafficLight extends SignalRecord {
  static {
    this.attribute("state", "string");
    this.serialize("nick");
    this.enum("rank", { low: 0, high: 1 });
  }

  sealed(): number {
    return this.stamp();
  }
}

export default class Memo extends SignalRecord {
  static {
    this.serialize("nick");
  }
}
