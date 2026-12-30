import { Base, type Relation } from "@blazetrails/activerecord";

export class Post extends Base {
  static {
    this.attribute("title", "string");
    this.attribute("body", "string");
    this.scope("limitBy", function (this: Relation<Post>, l: number) {
      return this.limit(l);
    });
  }

  static top(limit: number): Relation<Post> {
    return this.limit(limit);
  }
}
