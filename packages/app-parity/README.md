# @blazetrails/app-parity

Reports how much of a Rails application its trails port covers. It reads both
sides from source: neither application is booted, and the Rails one needs no
`bundle install`.

```sh
pnpm add -D @blazetrails/app-parity
```

It needs `ruby` 3.3 or later on `PATH`, with `prism`, which that Ruby ships.

Describe the comparison in `parity.config.ts` at the root of the trails app.
Paths are relative to the file:

```ts
import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: "../my-rails-app" },
  port: { root: "." },
  surfaces: ["api", "tests"],
});
```

`name` sets the name the report prints; it defaults to the port's directory.

```sh
pnpm trails-parity                # every surface in the config
pnpm trails-parity api --missing  # one surface, listing what is missing
pnpm trails parity --json         # the same tool, as a trails command
```

| Surface | Rails side                                     | trails side                                     |
| ------- | ---------------------------------------------- | ----------------------------------------------- |
| `api`   | each `def` and `scope` under `app/` and `lib/` | the member of that name in the file it ports to |
| `tests` | each `test "…"` and `def test_*` under `test/` | the `it` / `test` title in the file it ports to |

Methods a macro generates (`attr_*`, `delegate`, associations, `enum`) are not
counted on either side. `--min-api <pct>` and `--min-tests <pct>` exit 1 below
that share.

The package also holds the Ruby to TypeScript naming rules and the test-title
extractor that `@blazetrails/parity` uses. It ships its TypeScript source, which
the `trails-parity` command loads through `tsx`.
