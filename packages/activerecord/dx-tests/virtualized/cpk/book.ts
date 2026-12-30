import { Base, type Relation } from "@blazetrails/activerecord";

export class Book extends Base {
  static {
    this.attribute("author_id", "integer");
    this.attribute("revision", "integer");
    this.hasOne("book", { primaryKey: "author_id", foreignKey: "author_id" });
    this.scope("limitBy", function (this: Relation<Book>, l: number) {
      return this.limit(l);
    });
  }

  static top(limit: number): Relation<Book> {
    return this.limit(limit);
  }
}
