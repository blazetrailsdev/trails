export class Post extends Base {
  declare tags: import("@blazetrails/activerecord").AssociationProxy<Tag>;

  static {
    this.hasAndBelongsToMany("tags");
  }
}
export interface Post {
  id: string | number | bigint | null | undefined;
  constructor: typeof Post;
}

