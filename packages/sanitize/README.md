# @blazetrails/sanitize

The port of the `sanitize` gem 7.0.4 (`vendor/sanitize/v7.0.4/`), an
allowlist-based HTML and CSS sanitizer. The port is in progress (RFC 0407): the
built-in configs, `Sanitize.Config.merge`, the HTML sanitizer and the CSS
sanitizer `Sanitize.CSS` are here. The gem's own test suites are still being
ported.

```ts
import { Sanitize } from "@blazetrails/sanitize";

Sanitize.fragment('<b><a href="http://foo.com/">foo</a></b>');
Sanitize.fragment(html, Sanitize.Config.RELAXED);
Sanitize.document(html, Sanitize.Config.RELAXED);
```

`Sanitize.nodeBang(node, config)` is the gem's `Sanitize.node!`: it sanitizes a
Nokogiri node in place. A transformer is a function, or an object with a `call`
method, that takes `{ config, isAllowlisted, node, nodeName, nodeAllowlist }`. It
may return `{ nodeAllowlist: [node] }`. Transformers are synchronous, as in the
gem: one that returns a promise raises a `TypeError`.

```ts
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
