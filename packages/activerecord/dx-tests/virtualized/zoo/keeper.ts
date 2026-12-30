import { Base, type Relation } from "@blazetrails/activerecord";

export class Keeper extends Base {
  static {
    this.attribute("name", "string");
    this.attribute("email", "string");
    this.scope("named", function (this: Relation<Keeper>, name: string) {
      return this.where({ name });
    });
  }

  static search(name: string): Relation<Keeper> {
    return this.where({ name });
  }
}
