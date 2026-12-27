# @blazetrails/sanitize

The port of the `sanitize` gem 7.0.4 (`vendor/sanitize/v7.0.4/`), an
allowlist-based HTML and CSS sanitizer. The port is in progress (RFC 0407): the
built-in configs, `Sanitize.Config.merge` and the CSS sanitizer `Sanitize.CSS`
are here. The HTML sanitizer is not yet, so this package cleans CSS but no HTML
today.

```ts
import { Sanitize } from "@blazetrails/sanitize";

const config = Sanitize.Config.merge(Sanitize.Config.BASIC, {
  elements: [...Sanitize.Config.BASIC.elements, "table"],
});
```

```ts
Sanitize.CSS.properties("color: #fff; width: expression(alert(1))", Sanitize.Config.RELAXED);
Sanitize.CSS.stylesheet("a { color: red }", Sanitize.Config.RELAXED);
```

Config keys are camelCase (`allowComments`, `whitespaceElements`). The three
Symbols the gem tells apart from Strings keep their colon: `":all"` as a key of
`attributes`, `":data"` in a list of attributes, and `":relative"` in a list of
protocols.
