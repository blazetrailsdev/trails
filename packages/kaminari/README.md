# @blazetrails/kaminari

Scope-based pagination for ActiveRecord models and arrays, with view helpers that render
from partials you can override. It is the port of the Ruby
[kaminari](https://github.com/kaminari/kaminari) gem 1.3.3 (`kaminari-core`,
`kaminari-activerecord` and `kaminari-actionview` in one package).

## Install

```sh
pnpm add @blazetrails/kaminari
```

Import the engine in `config/application.ts`:

```ts
import "@blazetrails/kaminari/engine.js";
```

## Models

Every model has a `page` scope. Chaining is synchronous; anything that needs a count is a
promise.

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
import "@blazetrails/kaminari/engine.js";
import { ActionController } from "@blazetrails/actionpack";
declare class User extends Base {}
declare const params: ActionController.Parameters;
-->

```ts
const users = User.page(params.get("page")).per(10).padding(3);

users.currentPage(); // 1
await users.totalPages();
await users.isLastPage();
await users.nextPage(); // null on the last page
```

Set a default on the model with `paginatesPer(50)`, `maxPaginatesPer(100)` or
`maxPages(100)`. `User.page(1).withoutCount()` skips the count query and reads one extra
row instead, so `totalPages()` and `totalCount()` raise on it.

`Kaminari.paginateArray(items, { totalCount }).page(1).per(10)` paginates an array.

## Views

```tse
<%= paginate(this.users, { window: 2, theme: "admin" }) %>
<%= pageEntriesInfo(this.users) %>
<%= linkToPreviousPage(this.users, "Previous") %>
<%= linkToNextPage(this.users, "Next") %>
<%= relNextPrevLinkTags(this.users) %>
```

`pathToNextPage`, `pathToPrevPage`, `nextPageUrl` and `prevPageUrl` give the addresses alone.

Copy the partials into `app/views/kaminari` to change them:

```sh
bin/trails generate kaminari:views default
bin/trails generate kaminari:views default --views-prefix admin
```

The labels are `views.pagination.*` and `helpers.page_entries_info.*` in your locale files.

## Configuration

`bin/trails generate kaminari:config` writes `config/initializers/kaminari-config.ts`:

```ts
import { Kaminari } from "@blazetrails/kaminari";

Kaminari.configure((config) => {
  config.defaultPerPage = 25;
  config.maxPerPage = 100;
});
```

`pageMethodName` must be set before the first model is used.

## Differences from the gem

- The partials are `.tse` only. The gem's Haml and Slim copies, and `-e haml` / `-e slim`,
  are not ported.
- `kaminari:views THEME` reads the gem authors' `kaminari_themes` repository, which has no
  `.tse` templates today, so only `default` copies anything.
