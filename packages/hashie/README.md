# @blazetrails/hashie

The port of `Hashie::Mash` from the `hashie` gem 5.2.0
(`vendor/hashie/v5.2.0/`), the closure `require "hashie/mash"` loads, which is
all that OmniAuth uses. `Dash`, `Trash`, `Clash`, `Rash` and the other
extensions are not ported (`CLAUDE.md`, "Only the `Mash` closure is
ported").

```ts
import { Hashie } from "@blazetrails/hashie";

const mash = new Hashie.Mash({ name: "Ada", info: { email: "ada@example.com" } });
mash.name; // "Ada"
mash.info.email; // "ada@example.com"
mash.isName; // "Ada" (Ruby's `name?`)
```

`isName` is Ruby's `name?`, `nameBang` is `name!`, and an assignment
(`mash.nickname = "ada"`) stores the key. A key that a `Mash` method hides is
read with `mash.get("size")`. `Mash.load` and `with_accessors!` are not
ported.
