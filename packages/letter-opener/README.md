# @blazetrails/letter-opener

Opens mail in the browser instead of sending it, and serves a page that lists
the mail an app has sent. It is the port of the Ruby
[letter_opener](https://github.com/ryanb/letter_opener) gem 1.10.0 and
[letter_opener_web](https://github.com/fgrehm/letter_opener_web) gem 3.0.0.

## Install

```sh
pnpm add -D @blazetrails/letter-opener
```

## Open each mail in the browser

Import the trailtie from `config/application.ts`, and set the delivery method in
`config/environments/development.ts`:

```ts
import "@blazetrails/letter-opener/trailtie";
```

```ts
config.actionMailer.deliveryMethod = "letter_opener";
config.actionMailer.performDeliveries = true;
```

Each mail is written to `tmp/letter-opener` and opened with
[`open`](https://github.com/sindresorhus/open).

```ts
import { LetterOpener } from "@blazetrails/letter-opener";

LetterOpener.configure((config) => {
  config.location = Trails.root()!.join("tmp", "my_mails");
  config.messageTemplate = "light";
  config.fileUriScheme = "file://///wsl$/Ubuntu-18.04";
});
```

| Option            | What it does                                                   |
| ----------------- | -------------------------------------------------------------- |
| `location`        | Where mail is written. The default is `tmp/letter-opener`      |
| `messageTemplate` | `"default"` shows the headers; `"light"` shows only the body   |
| `fileUriScheme`   | A prefix for the path that is opened. The default is no prefix |

`trails tmp:letter-opener` removes the written mail, and `trails tmp:clear` runs
it too. Set `LAUNCHY_DRY_RUN=true` to print the command and open nothing.

On Linux, the command in `$BROWSER` opens the mail. Without it, the desktop's own
opener, `xdg-open` or a well-known browser on `PATH` does. On WSL, set `$BROWSER`,
for example to `wslview`.

When none of these is found, as in a container, the mail is still written. The
delivery then raises `Launchy.CommandNotFoundError`, whose message has the path of
the file. Use `letter_opener_web` there, or set `LAUNCHY_DRY_RUN=true` and
`BROWSER=/dev/null`.

Without Trails, use it with `@blazetrails/mail`:

```ts
import { DeliveryMethod } from "@blazetrails/letter-opener";
import { Mail } from "@blazetrails/mail";

Mail.defaults(function () {
  this.deliveryMethod(DeliveryMethod, { location: "/tmp/letter-opener" });
});
```

## Browse the sent mail

Import the engine from `config/application.ts` and mount it in
`config/routes.ts`:

```ts
import { Engine } from "@blazetrails/letter-opener/letter-opener-web";

if (Trails.env.isDevelopment()) this.mount(Engine, undefined, { at: "/letter_opener" });
```

Then visit `/letter_opener`. The page works with the `letter_opener` delivery
method. To browse mail without opening each one, as in a container, use
`letter_opener_web`:

```ts
config.actionMailer.deliveryMethod = "letter_opener_web";
```

Its mail is read from `LetterOpenerWeb.config().lettersLocation`:

```ts
import { LetterOpenerWeb } from "@blazetrails/letter-opener/letter-opener-web";

LetterOpenerWeb.configure((config) => {
  config.lettersLocation = Trails.root()!.join("your", "new", "path");
});
```

## Differences from the gems

- The two gems are one package. `letter_opener_web` is the
  `@blazetrails/letter-opener/letter-opener-web` entry.
- The npm package `open` stands in for the `launchy` gem. Of launchy's options,
  only the dry run is supported. Browsers that run in a terminal, such as `links`
  and `lynx`, are not supported, even in `$BROWSER`: `open` gives them no terminal.
- Mail is kept in `tmp/letter-opener`, not `tmp/letter_opener`.
- `Letter`'s readers and `Message`'s renderers return promises.
