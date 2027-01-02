export class Comment extends Base {
  static {
    this.belongsTo("commentable", { polymorphic: true });
  }
}
export interface Comment {
  get commentable(): import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('commentable') in the controller, typed Preloaded<Comment, 'commentable'>">;
  set commentable(value: import("@blazetrails/activerecord").Base | null);
  id: string | number | bigint | null | undefined;
  constructor: typeof Comment;
}

