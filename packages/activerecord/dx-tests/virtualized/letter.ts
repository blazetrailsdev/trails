import { Base } from "@blazetrails/activerecord";

export class Document extends Base {
  static {
    this.abstractClass = true;
    this.attribute("nick", "string");
    this.attribute("rank", "integer");
    this.attribute("sent_at", "string");
    this.aliasAttribute("handle", "nick");
    this.scope("recent", function () {
      return this.order("sent_at");
    });
  }

  static sentAt(sentAt: string) {
    return this.where({ sent_at: sentAt });
  }

  protected stamp(): string {
    return this.sent_at;
  }
}

export class Letter extends Document {
  static {
    this.attribute("sent_at", "integer");
    this.serialize("nick");
    this.enum("rank", { low: 0, high: 1 });
  }

  sealed(): string {
    return this.stamp();
  }
}

export default class Memo extends Document {
  static {
    this.serialize("nick");
  }
}
