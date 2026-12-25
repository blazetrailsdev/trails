# @blazetrails/sanitize

The port of the `sanitize` gem 7.0.4 (`vendor/sanitize/v7.0.4/`), an
allowlist-based HTML and CSS sanitizer. The port is in progress (RFC 0407): the
built-in configs and `Sanitize.Config.merge` are here; the sanitizer itself is
not yet, so this package does not clean any HTML or CSS today.

```ts
import { Sanitize } from "@blazetrails/sanitize";

const config = Sanitize.Config.merge(Sanitize.Config.BASIC, {
  elements: [...Sanitize.Config.BASIC.elements, "table"],
});
```

Config keys are camelCase (`allowComments`, `whitespaceElements`). The three
Symbols the gem tells apart from Strings keep their colon: `":all"` as a key of
`attributes`, `":data"` in a list of attributes, and `":relative"` in a list of
protocols.
