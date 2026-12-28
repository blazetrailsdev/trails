# Home page example

The slice of a trails blog that [blazetrails.dev](https://blazetrails.dev) shows. The home page follows one new
post through excerpts of six files, and `/loves-rails` shows whole files, `FeedsController` and the mailer view
among them. Each file uses
several frameworks: the `Post` model uses Active Record, Active Storage, Action Text, Active Record encryption,
Turbo broadcasts and an Active Job callback. The job delivers an Action Mailer email, and the controller and
view are Action Pack and Action View.

This is not an app to serve: it has no schema, no environments and an in-memory database. `bin/trails` and
`config/` hold only what `bin/trails openapi` needs to boot the app and draw its routes. To typecheck it locally:

```sh
pnpm --filter @blazetrails/example-homepage typecheck
```

## Type-only declarations

These are types only; the members exist at run time and do not reach the class's static type yet:

- `Post` declares `richTextBody` and the class-level `withRichTextBody`, which `hasRichText("body")` defines, and
  through it `withAttachedCoverImage`, which `hasOneAttached("coverImage")` defines.
- `Post` declares `author` and `Comment` declares `post`, the readers their `belongsTo` calls define.
- `PostMailer` declares its class-level `published`, which `ActionMailer::Base.method_missing` answers. The story
  `actionmailer-action-class-methods-are-typed` tracks removing it.

## The site's compiler errors

The site shows three errors, each from a scratch edit of this app:

- a typo in `PostsController#publish`, on the home page and `/loves-rails`;
- a `render` in the `PostMailer#published` email that passes `posts/byline` the wrong local, on `/loves-rails`;
- a typo in `app/javascript/feed.ts`, the frontend that calls the generated client, on `/is-js-native`.

`hero/` holds the edited files and the error each reports (`hero/errors.json`), and the pages read both from there.
`pnpm check:hero` copies `app`, applies the edits, compiles it (the views build, then the model-aware type check, as
`bin/trails build` runs them), maps the view's error back to its `.tse` line and column through the generated source
map, and fails unless each edited file reports exactly the error in `errors.json`. The CI Website job runs it after
the build.

## The generated OpenAPI document and client

`FeedsController#show` renders `post.asJson({ only: ["title"] })`, and the generator reads that body's type.
`pnpm openapi` runs `bin/trails openapi --output openapi.json --client`, which draws `config/routes.ts` and writes
`openapi.json` and the typed client `app/javascript/api.generated.ts`. Both are committed. `pnpm check:openapi`
adds `--check`, which fails when either differs from what the generator writes, and the CI Website job runs it
after the hero check.
