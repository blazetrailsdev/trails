export class Post extends Base {
  static {
    this.belongsTo("author");
  }
}
export interface Post {
  get author(): Author | null | import("@blazetrails/activerecord").AssociationNotLoaded<Author | null, ".includes('author') in the controller, typed Preloaded<Post, 'author'>">;
  set author(value: Author | null);
  id: string | number | bigint | null | undefined;
  constructor: typeof Post;
}

