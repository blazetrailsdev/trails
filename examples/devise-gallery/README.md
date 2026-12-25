# Devise gallery

One app with a page for each ported Devise plugin. A page explains what its
plugin adds and lets you go through the whole flow.

The index lists every plugin the gallery will cover and says which are still to
come. So far there is one page, on how mail opens, and no Devise package is
installed yet.

## Run it

Build the workspace once from the repo root (`pnpm install && pnpm build`). Then,
from this directory:

```sh
bin/trails server   # or `pnpm dev`; serves on :3000
pnpm test           # vitest: HTTP integration tests
pnpm build          # bin/trails build: compile the views and type-check the app
```

## Mail

In development, `@blazetrails/letter-opener` opens each message in a new browser
tab instead of sending it. Try it at
[`/letter-opener`](http://localhost:3000/letter-opener).

Each message is also kept in `tmp/letter-opener`. On a machine with no browser,
such as a container, read it there: the app carries on without opening a tab.
`bin/trails tmp:letter-opener` removes the messages.

In production, set `SECRET_KEY_BASE`: the app has no credentials file, and does not boot
without it.

## What is where

| Path                                        | What it holds                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `app/models/plugin.ts`                      | The list of plugins on the index                                       |
| `app/views/layouts/plugin.html.tse`         | The layout every plugin page shares                                    |
| `app/controllers/demo/`                     | The demo buttons' actions, kept apart from the code worth copying      |
| `app/helpers/application-helper.ts`         | `linkToSource`, for a page's list of files to read                     |
| `public/gallery.css`                        | The styles, served as they are, with no asset build                    |
| `config/environments/development.ts`        | The `letterOpener` delivery method                                     |
| `test/test-helpers/letter-opener-helper.ts` | Reads the last message letter_opener wrote, so a test can follow links |

Production does not draw the demo buttons' routes, so copying the app does not
copy them.

## Add a plugin's page

1. Give its controller `this.layout("plugin")`.
2. In the view, set `contentFor` for `title`, `adds`, `flow` and `files`. Add `demo`
   if the page has demo buttons; without it the layout leaves that part out. The
   rest of the view follows the flow, which is the place for a form.
3. Put the demo buttons' actions in `app/controllers/demo/`, and their routes in the
   `demo` namespace of `config/routes.ts`. Show them only outside production.
4. Add the page's `path` to its plugins in `app/models/plugin.ts`, which moves them to
   "Ready to try" on the index.
5. Test the flow over HTTP. After a step that sends mail, `lastMessage()` returns the
   subject, the text and the links:

```ts
const { links } = await lastMessage();
await t.get(links[0]);
```

The test environment sets `LAUNCHY_DRY_RUN`, so no test opens a browser, and `BROWSER`,
because on Linux the dry run needs a command to print. It writes
its messages to `tmp/letter-opener-test`; call `clearMessages()` before each test.
