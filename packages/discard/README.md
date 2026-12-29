# @blazetrails/discard

Soft deletes for Active Record models. A port of the
[discard](https://github.com/jhawthorn/discard) gem 2.0.0: a model gets a `discarded_at`
column, scopes to filter on it, and `discard` and `undiscard` to set and clear it. `destroy`,
`delete` and the default scope are left alone.

## Install

```sh
pnpm add @blazetrails/discard
```

Add the column to each table that needs it:

```sh
trails g migration AddDiscardedAtToPosts discarded_at:datetime:index
```

## Use

```ts
import { Base, type ScopeMethod, type ScopeOn } from "@blazetrails/activerecord";
import { include, type Included } from "@blazetrails/activesupport";
import { Discard, type ClassMethods, type Model } from "@blazetrails/discard";

export interface Post extends Included<Model> {}

export class Post extends Base {
  declare static kept: ScopeMethod<Post>;
  declare static discarded: ScopeMethod<Post>;
  declare static discardAll: typeof ClassMethods.discardAll;

  static {
    include(this, Discard.Model);
  }
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends Base> {
    kept: ScopeOn<T, Post>;
  }
}
```

The `declare` lines and the `declare module` block are types only. Write the ones you use;
`discardAll` and the other three bulk methods are already typed on a relation.

<!-- typecheck:setup
import { Base, type ScopeMethod } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import type { ClassMethods, Model } from "@blazetrails/discard";
interface Post extends Included<Model> {}
declare class Post extends Base {
  static kept: ScopeMethod<Post>;
  static discarded: ScopeMethod<Post>;
  static discardAll: typeof ClassMethods.discardAll;
}
-->

```ts
const post = await Post.createBang({ title: "Hello" });

await post.discard(); // true
post.isDiscarded(); // true
await post.discard(); // false: it already is
await post.discardBang(); // raises Discard.RecordNotDiscarded

await Post.kept(); // []
await Post.discarded(); // [post]

await post.undiscard(); // true
await Post.where({ author_id: 1 }).discardAll(); // one UPDATE a record, with callbacks
```

| On the class                                        | On a record                              |
| --------------------------------------------------- | ---------------------------------------- |
| `kept`, `undiscarded`, `discarded`, `withDiscarded` | `isKept`, `isUndiscarded`, `isDiscarded` |
| `discardAll`, `discardAllBang`                      | `discard`, `discardBang`                 |
| `undiscardAll`, `undiscardAllBang`                  | `undiscard`, `undiscardBang`             |

`discardAll` runs callbacks and one query a record. `updateAll({ discarded_at: Time.current() })`
is one query and runs none.

## Another column

<!-- typecheck:skip -->

```ts
static {
  include(this, Discard.Model);
  this.discardColumn = "deleted_at";
}
```

## Default scope

A default scope is best avoided. With one, `withDiscarded` lifts it:

<!-- typecheck:skip -->

```ts
static {
  include(this, Discard.Model);
  this.defaultScope(function () {
    return (this as unknown as typeof Post).kept();
  });
}
```

`Post.withDiscarded().discarded()` is then the discarded posts, and `Post.discarded()` is empty.

## Callbacks

`beforeDiscard`, `aroundDiscard`, `afterDiscard` and the same three for `Undiscard`. They run
in the transaction that writes the column, so one that raises rolls it back in the
database (the record in memory keeps its new value until you `reload` it), and
`kernelThrow(":abort")` in a `before` callback cancels it.

<!-- typecheck:skip -->

```ts
declare static afterDiscard: typeof Base.afterSave;

static {
  include(this, Discard.Model);
  this.hasMany("comments");
  this.afterDiscard(async (post) => {
    await post.comments.discardAll();
  });
}
```

The save callbacks run too; validations do not. `isDiscarded` is false in `beforeDiscard` and
true in `afterDiscard`.
