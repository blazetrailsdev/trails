export class Comment extends Base {
  static {
    this.belongsTo("commentable", { polymorphic: true });
  }
}
export interface Comment {
  get commentable(): import("@blazetrails/activerecord").Base | null | Promise<import("@blazetrails/activerecord").Base | null>;
  set commentable(value: import("@blazetrails/activerecord").Base | null);
  constructor: typeof Comment;
}

