import { Base } from "@blazetrails/activerecord";

export class Friendship extends Base {
  static {
    this.belongsTo("author");
    this.belongsTo("friend", { className: "Author" });
  }
}
