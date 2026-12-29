declare module "@blazetrails/ruby-compat/object" {
  interface ConstantTable {
    "Author": typeof import("../../../app/models/author.js").Author;
    "Friendship": typeof import("../../../app/models/friendship.js").Friendship;
    "Post": typeof import("../../../app/models/post.js").Post;
  }
}

export {};
