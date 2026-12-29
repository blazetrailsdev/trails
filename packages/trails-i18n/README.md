# @blazetrails/trails-i18n

The [rails-i18n](https://github.com/svenfuchs/rails-i18n) gem for trails: the
framework's own text (validation messages, dates, numbers, time distances) in
123 locales, with the plural rules, ordinals and transliteration they need.

## Install

```bash
pnpm add @blazetrails/trails-i18n
```

Name the locales your application uses in `config/application.ts`:

```ts
import "@blazetrails/trails-i18n";
import { Trails } from "@blazetrails/trailties";

export class Application extends Trails.Application {
  static {
    Trails.Application.register(this, import.meta.dirname);

    this.config.i18n.availableLocales = ["en", "fr", "pt-BR"];
    this.config.i18n.defaultLocale = "fr";
  }
}
```

**Set `availableLocales`.** Without it, every locale is loaded. That is 291
files instead of the 9 that `["en", "fr", "ru"]` loads, about 0.25 s more at
boot and 8 MB more of heap (Node 26 on a desktop machine).

Names are exact: `"fr"` does not load `"fr-CA"`. The names are the file names in
[`lib/rails/locale`](lib/rails/locale).

A Cloudflare Worker or Lambda bundle holds the files of the locales that
`availableLocales` names when `vite build` runs. If you set it per environment,
in `config/environments/`, build in the environment you deploy
(`TRAILS_ENV=production vite build`).

## Choosing what is loaded

The package has four modules: `locale`, `pluralization`, `ordinals` and
`transliteration`. All are loaded unless you name some:

<!-- typecheck:setup
import "@blazetrails/trails-i18n";
import { Trails } from "@blazetrails/trailties";
declare const application: InstanceType<typeof Trails.Application>;
-->

```ts
application.config.trailsI18n.enabledModules = ["locale", "pluralization"];
```

## Changing a translation

Put the key in your application's `config/locales`. The application's files, and
those of its engines, load after this package's and win:

```yaml
# config/locales/fr.yml
fr:
  date:
    formats:
      long: "le %d/%m/%Y"
```

## Plural rules and backends

As in Rails, the package adds its plural rules to the class of the backend in
place before `config.i18n.backend` is applied, which is `I18n.Simple`.

| Your backend                       | Plural rules                                                     |
| ---------------------------------- | ---------------------------------------------------------------- |
| none chosen                        | work                                                             |
| an `I18n.Chain` holding a `Simple` | work                                                             |
| a subclass of `I18n.Simple`        | work                                                             |
| a class of your own                | include `I18n.Pluralization` into it yourself                    |
| `I18n.KeyValue` alone              | none: it cannot store a rule function. Chain it with a `Simple`. |

## Reporting a wrong translation

The translations are generated from the gem and are not edited here. Report a
wrong one to [rails-i18n](https://github.com/svenfuchs/rails-i18n/issues): the
fix reaches this package with the next version bump. Until then, change the
string in `config/locales`.
