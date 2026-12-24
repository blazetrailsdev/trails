import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { NotDefinedError } from "../../lib/pundit.js";
import { InstanceTracking } from "./lib/instance-tracking.js";

interface Published {
  published(): string;
  read(): string;
}

interface Owned {
  user: unknown;
}

export class BasePolicy {
  static BaseScope = class {
    readonly user: unknown;
    readonly scope: Published;

    constructor(user: unknown, scope: Published) {
      InstanceTracking.track(new.target);
      this.user = user;
      this.scope = scope;
    }
  };

  readonly user: unknown;
  readonly record: unknown;

  constructor(user: unknown, record: unknown) {
    InstanceTracking.track(new.target);
    this.user = user;
    this.record = record;
  }
}

export class ArticleTagOtherNamePolicy extends BasePolicy {
  isShow(): boolean {
    return true;
  }

  isDestroy(): boolean {
    return false;
  }

  get tag(): unknown {
    return this.record;
  }
}

export class BlogPolicy extends BasePolicy {
  get blog(): unknown {
    return this.record;
  }
}

export class CommentPolicy extends BasePolicy {
  static Scope = class extends BasePolicy.BaseScope {
    resolve(): unknown {
      const { CommentScope } = TopLevel as unknown as {
        CommentScope: new (scope: unknown) => unknown;
      };
      return new CommentScope(this.scope);
    }
  };

  get comment(): unknown {
    return this.record;
  }
}

export class CriteriaPolicy extends BasePolicy {
  get criteria(): unknown {
    return this.record;
  }
}

export class DefaultScopeContainsErrorPolicy extends BasePolicy {
  static Scope = class extends BasePolicy.BaseScope {
    resolve(): unknown {
      throw new RuntimeError("This is an arbitrary error that should bubble up");
    }
  };
}

export class DenierPolicy extends BasePolicy {
  isUpdate(): boolean {
    return false;
  }
}

export class DummyCurrentUserPolicy extends BasePolicy {
  static Scope = class extends BasePolicy.BaseScope {
    resolve(): unknown {
      return this.user;
    }
  };
}

export class NilClassPolicy extends BasePolicy {
  static Scope = class {
    constructor(..._args: unknown[]) {
      throw new NotDefinedError("Cannot scope NilClass");
    }
  };

  isShow(): boolean {
    return false;
  }

  isDestroy(): boolean {
    return false;
  }
}

export class PostPolicy extends BasePolicy {
  static Scope = class extends BasePolicy.BaseScope {
    resolve(): unknown {
      return this.scope.published();
    }
  };

  get post(): Owned {
    return this.record as Owned;
  }

  isUpdate(): boolean {
    return this.post.user === this.user;
  }

  isEdit(): boolean {
    return this.isUpdate();
  }

  isDestroy(): boolean {
    return false;
  }

  isShow(): boolean {
    return true;
  }

  permittedAttributes(): string[] {
    if (this.post.user === this.user) {
      return ["title", "votes"];
    } else {
      return ["votes"];
    }
  }

  permittedAttributesForRevise(): string[] {
    return ["body"];
  }
}

export class PublicationPolicy extends BasePolicy {
  static Scope = class extends BasePolicy.BaseScope {
    resolve(): unknown {
      return this.scope.published();
    }
  };

  isCreate(): boolean {
    return true;
  }
}

export class WikiPolicy {
  static Scope = class {
    initalize(): void {}
  };
}

export const Project = {
  CommentPolicy: class extends BasePolicy {
    static Scope = class extends BasePolicy.BaseScope {
      resolve(): unknown {
        return this.scope;
      }
    };

    isUpdate(): boolean {
      return true;
    }

    get comment(): unknown {
      return this.record;
    }
  },
  CriteriaPolicy: class extends BasePolicy {
    get criteria(): unknown {
      return this.record;
    }
  },
  PostPolicy: class extends BasePolicy {
    static Scope = class extends BasePolicy.BaseScope {
      resolve(): unknown {
        return this.scope.read();
      }
    };

    get post(): unknown {
      return this.record;
    }
  },
  Admin: {
    CommentPolicy: class extends BasePolicy {
      isUpdate(): boolean {
        return true;
      }

      isDestroy(): boolean {
        return false;
      }
    },
  },
};

export const ProjectOneTwoThree = {
  AvatarFourFiveSixPolicy: class extends BasePolicy {},
  CommentFourFiveSixPolicy: class extends BasePolicy {},
  CriteriaFourFiveSixPolicy: class extends BasePolicy {},
  PostFourFiveSixPolicy: class extends BasePolicy {},
  TagFourFiveSixPolicy: class extends BasePolicy {},
};

for (const [name, klass] of Object.entries({
  BasePolicy,
  ArticleTagOtherNamePolicy,
  BlogPolicy,
  CommentPolicy,
  CriteriaPolicy,
  DefaultScopeContainsErrorPolicy,
  DenierPolicy,
  DummyCurrentUserPolicy,
  NilClassPolicy,
  PostPolicy,
  PublicationPolicy,
  WikiPolicy,
})) {
  constSet(TopLevel, name, klass);
}

const { Admin, ...policies } = Project;
const project = constSet(TopLevel, "Project", Project);
for (const [name, klass] of Object.entries(policies)) constSet(project, name, klass);
constSet(constSet(project, "Admin", Admin), "CommentPolicy", Admin.CommentPolicy);

constSet(TopLevel, "ProjectOneTwoThree", ProjectOneTwoThree);
for (const [name, klass] of Object.entries(ProjectOneTwoThree)) {
  constSet(ProjectOneTwoThree, name, klass);
}
