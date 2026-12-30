import { Base, type Relation } from "@blazetrails/activerecord";

export class Member extends Base {
  static {
    this.attribute("name", "string");
    this.attribute("email", "string");
    this.belongsTo("member");
    this.hasMany("members", { className: "Member" });
    this.scope("named", function (this: Relation<Member>, name: string) {
      return this.where({ name });
    });
  }

  static search(name: string): Relation<Member> {
    return this.where({ name });
  }
}
