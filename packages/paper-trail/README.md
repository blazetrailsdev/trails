# @blazetrails/paper-trail

Records a version each time a model is created, updated, destroyed or touched, so
you can see who changed what and go back. It is the port of the Ruby
[paper_trail](https://github.com/paper-trail-gem/paper_trail) gem 17.0.1.

<!-- typecheck:setup
import "@blazetrails/paper-trail";
import { Base } from "@blazetrails/activerecord";
declare class ApplicationRecord extends Base {}
interface Article {
  title: string;
}
-->

```ts
import type { PaperTrailModel } from "@blazetrails/paper-trail";

interface Article extends PaperTrailModel {}
class Article extends ApplicationRecord {
  static {
    this.hasPaperTrail();
  }
}

const article = await Article.create({ title: "First" });
await article.update({ title: "Second" });

const version = (await article.versions.last())!;
version.event; // "update"
await version.changeset(); // { title: ["First", "Second"], … }
const before = (await version.reify()) as Article;
before.title; // "First"
await before.save(); // puts it back
```

## Install

```sh
pnpm add @blazetrails/paper-trail
bin/trails generate paper-trail:install --with-changes
bin/trails db:migrate
```

The install generator adds this line to `config/application.ts`:

```ts
import "@blazetrails/paper-trail/frameworks/trails.js";
```

**Do not remove it.** It adds the controller methods and clears
`whodunnit` when a request or job ends. Without it, a request can record the user of
an earlier one. In Ruby the gem does this itself when Rails is loaded.

A generated application's `Bundler.require` loads the rest of the package. Without it,
add `import "@blazetrails/paper-trail";` too.

The `object` column holds YAML, and `reify` and `changeset` raise
`Psych::DisallowedClass` for a class that is not permitted, as in Rails. Permit the
ones a row holds in `config/application.ts`:

<!-- typecheck:setup
import "@blazetrails/trailties/all";
-->

```ts
import { Trails } from "@blazetrails/trailties";
import { Value } from "@blazetrails/activerecord/type/time.js";
import { TimeWithZone, TimeZone } from "@blazetrails/activesupport";
import { Date, Time } from "@blazetrails/date";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";

export class Application extends Trails.Application {
  static {
    this.config.activeRecord.yamlColumnPermittedClasses = [
      Value,
      TimeWithZone,
      TimeZone,
      BigDecimal,
      Date,
      Symbol,
      Time,
    ];
  }
}
```

`--with-changes` adds the `object_changes` column, which `changeset()` and the
`whereObjectChanges*` queries need.

## What to `await`

Everything that reads or writes the database answers a promise:

- on a version: `reify`, `changeset`, `next`, `previous`, `index`,
  `paperTrailOriginator`
- on `record.paperTrail`: `nextVersion`, `previousVersion`, `versionAt`,
  `versionsBetween`, `originator`, `saveWithVersion`, `updateColumns`
- `PaperTrail.cleanVersionsBang()`

The functions you pass to `hasPaperTrail` (`if`, `unless`, `only`, `ignore`,
`skip`, `meta`) and a function set as `whodunnit` can be `async`.

`Version.whereObject` and the other `whereObject*` methods build a relation, so
they are not `async`, but they look at the type of a column. If nothing has used the
model yet, call `await PaperTrail.Version.loadSchema()` first.

## Options

<!-- typecheck:setup
import "@blazetrails/paper-trail";
import { Base } from "@blazetrails/activerecord";
declare class ApplicationRecord extends Base {}
-->

```ts
class Article extends ApplicationRecord {
  declare published: boolean;
  declare body: string;

  static {
    this.hasPaperTrail({
      on: ["create", "update", "destroy", "touch"],
      only: ["title", "body"],
      ignore: ["viewCount"],
      skip: ["file"],
      if: (article: Article) => article.published,
      limit: 10,
      meta: {
        author_id: ":authorId",
        source: "import",
        word_count: (article: Article) => article.body.split(" ").length,
      },
      versions: { className: "ArticleVersion" },
    });
  }
}
```

In `meta`, `":authorId"` calls the record's `authorId`, and a string with no colon
is stored as it is. Each key of `meta` is a column of the versions table.

## Who did it

In a controller:

<!-- typecheck:setup
import "@blazetrails/paper-trail/frameworks/trails.js";
import { ActionController } from "@blazetrails/actionpack";
-->

```ts
export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":setPaperTrailWhodunnit");
  }
}
```

That records the `id` of `currentUser()`. To record something else, override
`userForPaperTrail()`, which can be `async`. `infoForPaperTrail()` returns extra
columns to fill in for each version, and `paperTrailEnabledForController()` turns
versioning off for a controller.

In a job, or anywhere else:

<!-- typecheck:setup
import { PaperTrail } from "@blazetrails/paper-trail";
-->

```ts
PaperTrail.request().whodunnit = "import job";
```

Trails clears this when the request or the job ends, so the next one starts empty.

To set it for some code only, pass a block:

<!-- typecheck:setup
import { PaperTrail } from "@blazetrails/paper-trail";
import type { Base } from "@blazetrails/activerecord";
declare const article: Base;
-->

```ts
await PaperTrail.request({ whodunnit: "importer" }, async () => {
  await article.update({ title: "Imported" });
});
await PaperTrail.request({ enabled: false }, () => article.touch());
```

`await` the call when the block is `async`. Blocks that run at the same time do not
see each other's settings.

## Outside Trails

If the app does not load `@blazetrails/trailties`, nothing clears the settings
between requests, just as in Ruby without request_store's middleware. Wrap each
request or job in an `ActiveSupport` executor that does it:

<!-- typecheck:setup
import { Executor, IsolatedExecutionState } from "@blazetrails/activesupport";
declare const executor: typeof Executor;
-->

```ts
executor.toComplete(() => IsolatedExecutionState.delete("paper_trail"));
```

Keeping two requests that run at the same time apart needs an async context, which
Node's `AsyncLocalStorage` gives. On a platform without one, overlapping requests
share the settings.

## JSON columns

Versions are stored as YAML in `text` columns. On PostgreSQL, change `object` and
`object_changes` to `json` or `jsonb` in the migration if you want to query them.
`whereObjectChanges`, `whereObjectChangesFrom`, `whereObjectChangesTo` and
`whereAttributeChanges` only work on those types, and raise
`PaperTrail.UnsupportedColumnType` on `text`. `whereObject` works on both.

To write JSON to `text` columns instead:

<!-- typecheck:setup
import { PaperTrail } from "@blazetrails/paper-trail";
-->

```ts
PaperTrail.serializer = PaperTrail.Serializers.JSON;
```

## Tests

`@blazetrails/paper-trail/vitest` turns versioning off before each test, clears
`whodunnit`, and adds three matchers. Import it in your setup file.

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
import { describe, expect, it } from "vitest";
declare class Article extends Base {}
declare const article: Article;
-->

```ts
import { describeWithVersioning, withVersioning } from "@blazetrails/paper-trail/vitest";

describe("Article", { meta: { versioning: true } }, () => {
  it("is versioned", async () => {
    expect(new Article()).beVersioned();
    const article = await Article.create({ title: "First" });
    await article.update({ title: "Second" });
    await expect(article).haveAVersionWith({ title: "First" });
  });
});

await withVersioning(() => article.update({ title: "Third" }));
```

`haveAVersionWithChanges` checks `object_changes`, so it needs a JSON column.

## Generators

- `paper-trail:install [ClassName]` writes the migration for the versions table and
  an initializer. `--with-changes` adds `object_changes`, and `--uuid` is for tables
  whose primary keys are UUIDs. The table is named after `ClassName`, which is
  `Version` if you leave it out.
- `paper-trail:update-item-subtype` writes a migration that fills in `item_subtype`
  for versions of STI records made before that column existed. If the model's
  inheritance column has changed since, give the old one and the ids it applies to:
  `"Animal(species):1..4"`. `--version-class-name` names the class when it is not
  `PaperTrail::Version`.

## Moving from Rails

A `versions` table written by the Ruby gem can be read as it is.

- **YAML classes.** Rows usually need the permitted classes in [Install](#install).

  On PostgreSQL, a model with a column that holds an array of times also needs two
  classes that belong to the database adapter, as in Rails:

  ```ts
  import { Data } from "@blazetrails/activerecord/connection-adapters/postgresql/oid/array.js";
  import { PG } from "@blazetrails/pg";

  // Add these to the list above: Data, PG.TextEncoder.Array
  ```

  A `json` or `jsonb` column needs none of them.

- **Whole floats.** JavaScript has one number type, so `whereObject({ price: 2 })`
  looks for the integer `2` and does not match a float column stored as `2.0`. Pass
  `new Number(2)`, or a value read from a record.
- **`RequestStore`.** There is no `request_store` package. If your app used
  `RequestStore` itself, use `ActiveSupport.CurrentAttributes`.
- **Names.** Options are camelCase (`className`, `versionLimit`). Column names stay
  as they are in the database.
- **Associations.** As in the Ruby gem since version 11, only the record itself is
  versioned, not its associations.
