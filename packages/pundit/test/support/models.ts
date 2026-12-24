import { Naming } from "@blazetrails/activemodel";
import type { ModelName } from "@blazetrails/activemodel";
import { constSet, extend } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import {
  ArticleTagOtherNamePolicy,
  BlogPolicy,
  PostPolicy,
  ProjectOneTwoThree,
} from "./policies.js";

export class Article {}

export class ArticleTag {
  static get policyClass(): typeof ArticleTagOtherNamePolicy {
    return ArticleTagOtherNamePolicy;
  }
}

export class Blog {}

export class ArtificialBlog extends Blog {
  static get policyClass(): typeof BlogPolicy {
    return BlogPolicy;
  }
}

export class Comment {
  declare static modelName: ModelName;
  static {
    extend(this, Naming);
  }
}

export class CommentFourFiveSix {
  static {
    extend(this, Naming);
  }
}

export class CommentScope {
  readonly originalObject: unknown;

  constructor(originalObject: unknown) {
    this.originalObject = originalObject;
  }
}

export class CommentsRelation {
  private _empty: boolean;

  constructor({ empty = false }: { empty?: boolean } = {}) {
    this._empty = empty;
  }

  isBlank(): boolean {
    return this._empty;
  }

  static get modelName(): ModelName {
    return Comment.modelName;
  }
}

export class DefaultScopeContainsError {
  static all(): void {}
}

export class DummyCurrentUser {}

export class Foo {}

export class Post {
  readonly user: unknown;

  constructor(user: unknown = null) {
    this.user = user;
  }

  static published(): string {
    return ":published";
  }

  static read(): string {
    return ":read";
  }

  toString(): string {
    return "Post";
  }

  inspect(): string {
    return "#<Post>";
  }
}

export class PostFourFiveSix {
  readonly user: unknown;

  constructor(user: unknown) {
    this.user = user;
  }
}

export class Wiki {}

const CustomerPost = class extends Post {
  static {
    extend(this, Naming);
  }

  static get policyClass(): typeof PostPolicy {
    return PostPolicy;
  }
};

export const Customer = { Post: CustomerPost };

export const AvatarFourFiveSix = class {
  static {
    extend(this, Naming);
  }
};

export const TagFourFiveSix = class {
  readonly user: unknown;

  constructor(user: unknown) {
    this.user = user;
  }
};

for (const [name, klass] of Object.entries({
  Article,
  ArticleTag,
  Blog,
  ArtificialBlog,
  Comment,
  CommentFourFiveSix,
  CommentScope,
  CommentsRelation,
  DefaultScopeContainsError,
  DummyCurrentUser,
  Foo,
  Post,
  PostFourFiveSix,
  Wiki,
})) {
  constSet(TopLevel, name, klass);
}

constSet(constSet(TopLevel, "Customer", Customer), "Post", CustomerPost);
constSet(ProjectOneTwoThree, "AvatarFourFiveSix", AvatarFourFiveSix);
constSet(ProjectOneTwoThree, "TagFourFiveSix", TagFourFiveSix);
