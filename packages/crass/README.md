# @blazetrails/crass

A CSS parser that follows the CSS Syntax Level 3 specification and keeps enough
of the source to write it back out. It is a TypeScript port of Ruby's
[crass](https://github.com/rgrove/crass).

```ts
import { Crass } from "@blazetrails/crass";

const tree = Crass.parse("a { color: red }");
Crass.Parser.stringify(tree); // "a { color: red }"

const properties = Crass.parseProperties("color: red; width: 1px");
```

`@blazetrails/html-sanitizer` uses it to scrub `style` attributes.
