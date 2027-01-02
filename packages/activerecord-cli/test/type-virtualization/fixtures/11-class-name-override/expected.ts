export class Post extends Base {
  declare remarks: import("@blazetrails/activerecord").AssociationProxy<Comment>;

  static {
    this.belongsTo("writer", { className: "Author" });
    this.hasMany("remarks", { className: "Comment" });
  }
}
export interface Post {
  get writer(): Author | null | import("@blazetrails/activerecord").AssociationNotLoaded<Author | null, ".includes('writer') in the controller, typed Preloaded<Post, 'writer'>">;
  set writer(value: Author | null);
  id: string | number | bigint | null | undefined;
  constructor: typeof Post;
}

