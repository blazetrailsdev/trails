# @blazetrails/inertia

React, Vue and Svelte pages served by Trails controllers, with no JSON API between them. It
is the port of the Ruby [inertia_rails](https://github.com/inertiajs/inertia-rails) gem
3.24.0, and it works with the upstream `@inertiajs/react`, `@inertiajs/vue3` and
`@inertiajs/svelte` packages.

## Install

```sh
pnpm add @blazetrails/inertia
```

Import it in `config/application.ts`:

```ts
import "@blazetrails/inertia";
```

Then set up the client, an example page and the layout:

```sh
bin/trails generate inertia:install --framework react --typescript
```

## Pages

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
declare class User extends Base {
  id: number;
  name: string;
}
declare class InertiaController extends ActionController.Base {
  protected stats(): Promise<{ total: number }>;
}
-->

```ts
import { ActionController } from "@blazetrails/actionpack";
import { InertiaRails } from "@blazetrails/inertia";

export class UsersController extends InertiaController {
  async index(): Promise<void> {
    await this.render({
      inertia: "users/index",
      props: {
        users: async () => (await User.all()).map((user) => user.asJson({ only: ["id", "name"] })),
        stats: InertiaRails.defer(() => this.stats()),
      },
    });
  }
}
```

`InertiaRails` also has `always`, `cache`, `deepMerge`, `live`, `merge`, `once`, `optional`
and `scroll`. `this.inertiaShare(...)` in a `static` block shares props with every page of a
controller. `redirectTo(path, { inertia: { errors: user.errors } })` carries errors to the
next page.

Generate a controller, or a whole resource, with its pages:

```sh
bin/trails generate inertia:controller Pages home about
bin/trails generate inertia:scaffold Post title:string body:text
```

## Typed props

Declare a page's props once and `tsc` checks both sides:

```ts
import type { Deferred } from "@blazetrails/inertia";

declare module "@blazetrails/inertia" {
  interface InertiaPages {
    "users/index": { users: { id: number; name: string }[]; stats: Deferred<{ total: number }> };
  }
}
```

`render` then rejects a missing or mistyped prop for `"users/index"`, and the page component
takes `PageProps<"users/index">`. A page you do not declare stays untyped.

## Server-side rendering

Set `config.ssrEnabled = true` and let the web server run the SSR process:

```ts
// config/puma.ts
import "@blazetrails/inertia/puma/plugin/inertia-ssr";
import type { DSL } from "@blazetrails/rackup";

export default function (this: DSL) {
  this.plugin("inertia_ssr");
}
```

## Tests

Import the matchers once, from a Vitest setup file or the test:

<!-- typecheck:setup
import { expect, it } from "vitest";
import type { IntegrationTest } from "@blazetrails/actionpack/testing";
declare const session: IntegrationTest;
-->

```ts
import "@blazetrails/inertia/testing/vitest";

it("lists the users", async () => {
  await session.get("/users");
  expect(session.inertia()).toRenderComponent("users/index");
  expect(session.inertia()).toHaveProps({ total: 3 });
});
```

`session` is an `ActionDispatch.IntegrationTest`. A test class that prefers assertions
includes `Helpers` from `@blazetrails/inertia/testing/minitest`.
