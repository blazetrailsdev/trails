# @blazetrails/pundit

[Pundit](https://github.com/varvet/pundit) 2.5.2 for trails: authorization with
plain policy classes.

## Always `await` a predicate

A policy's predicates return promises, and **a promise is always true**:

<!-- typecheck:setup
import { ActionController } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import { Authorization } from "@blazetrails/pundit";
import type { Included } from "@blazetrails/ruby-compat/include";
declare class Post extends Base {}
interface ApplicationController extends Included<typeof Authorization> {}
declare class ApplicationController extends ActionController.Base {}
-->

```ts
class PostsController extends ApplicationController {
  async edit(): Promise<void> {
    const post = await Post.find(1);

    if (!this.policy(post).isEdit()) return; // WRONG: never returns, so everyone may edit
    if (!(await this.policy(post).isEdit())) return; // right

    this.authorize(post); // WRONG: the action carries on before the answer is known
    await this.authorize(post); // right
  }
}
```

Three checks catch a missing `await`, and a new app has all of them:

- TypeScript rejects `if (policy(post).isEdit())`.
- ESLint reports an unawaited `authorize` (`no-floating-promises`) and a promise
  used as a condition (`no-misused-promises`).
- `trails build` reports a promise used as a condition in a `.tse` view, which
  ESLint does not read.

## Setup

Add `@blazetrails/pundit` to the `dependencies` in `package.json`. A trails app loads
it at boot, after trailties, through `Bundler.require` in `config/application.ts`.
If you import it there yourself, do so after `@blazetrails/trailties/all`: loaded
before, it adds no "Policies" row to `trails stats`.

```ts
// app/controllers/application-controller.ts
import { ActionController } from "@blazetrails/actionpack";
import { Authorization } from "@blazetrails/pundit";
import { include, type Included } from "@blazetrails/ruby-compat/include";

export interface ApplicationController extends Included<typeof Authorization> {}
export class ApplicationController extends ActionController.Base {
  static {
    include(this, Authorization);
    this.afterAction(":verifyAuthorized", { except: ["index"] });
    this.afterAction(":verifyPolicyScoped", { only: ["index"] });
  }
}
```

`trails generate pundit:install` writes `app/policies/application-policy.ts`, and
`trails generate pundit:policy post` writes `app/policies/post-policy.ts`.

To answer 403 instead of 500 in production:

<!-- typecheck:setup
import { Trails } from "@blazetrails/trailties";
-->

```ts
// config/application.ts
export class Application extends Trails.Application {
  static {
    this.config.actionDispatch.rescueResponses["Pundit::NotAuthorizedError"] = ":forbidden";
  }
}
```

### The user must not be a promise

`punditUser()` returns `this.currentUser()`, and it is not awaited. If your
`currentUser()` is async, as Devise's is, load the user before the action and
return it:

<!-- typecheck:setup
import { ActionController } from "@blazetrails/actionpack";
import type { Base } from "@blazetrails/activerecord";
import { Authorization } from "@blazetrails/pundit";
import { include } from "@blazetrails/ruby-compat/include";
declare class User extends Base {}
export interface ApplicationController {
  currentUser(): Promise<User | null>;
}
-->

```ts
export class ApplicationController extends ActionController.Base {
  declare _user: User | null;

  static {
    include(this, Authorization);
    this.beforeAction(":_loadUser");
  }

  async _loadUser() {
    this._user = await this.currentUser();
  }

  punditUser() {
    return this._user;
  }
}
```

A policy given a promise as its user or record raises a `TypeError`, because
`this.user != null` would otherwise be true for a visitor who is not signed in.

## Policies

<!-- typecheck:setup
import { Base, type Relation } from "@blazetrails/activerecord";
declare class User extends Base {}
declare class Post extends Base {
  author: User | null | Promise<User | null>;
}
declare class ApplicationScope {
  constructor(user: unknown, scope: unknown);
  protected readonly scope: unknown;
  resolve(): unknown;
}
declare class ApplicationPolicy {
  constructor(user: unknown, record: unknown);
  readonly user: unknown;
  readonly record: unknown;
  static Scope: typeof ApplicationScope;
}
-->

```ts
class Scope extends ApplicationPolicy.Scope {
  declare protected readonly scope: Relation<Post>;

  resolve() {
    return this.scope.where({ published: true });
  }
}

export class PostPolicy extends ApplicationPolicy {
  declare readonly user: User | null;
  declare readonly record: Post;

  async isUpdate() {
    return this.user != null && (await this.record.author) === this.user;
  }

  permittedAttributes() {
    return ["title", "body"];
  }

  static Scope = Scope;
}
```

Only `false`, `null` and `undefined` refuse, as in Ruby: `0` and `""` permit.

A constructor must require one or two arguments. A policy whose constructor takes
only optional or rest parameters raises `Pundit::InvalidConstructorError`.

**`resolve()` must not be `async`.** Returning a relation from an async function
runs its query, so `policyScope(Post).where(...)` would find an array.

## Names

| Ruby                            | trails                              |
| ------------------------------- | ----------------------------------- |
| `update?`                       | `isUpdate()`                        |
| `authorize post, :publish?`     | `authorize(post, "isPublish")`      |
| `authorize :dashboard, :show?`  | `authorize(":dashboard", "isShow")` |
| `policy_scope(Post)`            | `policyScope(Post)`                 |
| `permitted_attributes_for_edit` | `permittedAttributesForEdit()`      |
| `pundit_reset!`                 | `punditResetBang()`                 |

With no query, `authorize` asks for `is` plus the action's name: the action
`nextPage` asks `isNextPage()`.

## Typing `policy`

`policy(record)` knows only that the policy answers `is…` predicates. Name the
class to reach anything else:

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
import { Authorization } from "@blazetrails/pundit";
import type { Included } from "@blazetrails/ruby-compat/include";
declare class Post extends Base {}
declare class PostPolicy {
  readonly user: Base | null;
}
declare const post: Post;
declare const policy: Included<typeof Authorization>["policy"];
-->

```ts
policy<PostPolicy>(post).user;
```

## Reserved action names

Pundit's methods are never actions, not even when a controller overrides one, so
an action cannot be called:

`authorize`, `isPunditPolicyAuthorized`, `isPunditPolicyScoped`,
`permittedAttributes`, `policies`, `policy`, `policyScope`, `policyScopes`,
`pundit`, `punditParamsFor`, `punditPolicyScope`, `punditResetBang`,
`punditUser`, `skipAuthorization`, `skipPolicyScope`, `verifyAuthorized`,
`verifyPolicyScoped`.

## Testing policies

<!-- typecheck:setup
import { describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
declare class PostPolicy {
  constructor(user: Base | null, record: Base);
}
declare const stranger: Base;
declare const post: Base;
-->

```ts
import { permissions } from "@blazetrails/pundit/testing/rspec";

describe("PostPolicy", () => {
  permissions("isUpdate", "isEdit", () => {
    it("refuses a stranger", async () => {
      await expect(PostPolicy).not.toPermit(stranger, post);
    });
  });
});
```

`toPermit` passes when every listed permission is granted, and `.not.toPermit`
when every one is refused.
