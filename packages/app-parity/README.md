# @blazetrails/app-parity

Reports how much of a Rails application its trails port covers. It reads both
sides from source: neither application is booted, and the Rails one needs no
`bundle install`.

```sh
pnpm add -D @blazetrails/app-parity
```

It needs `ruby` 3.3 or later on `PATH`, with `prism`, which that Ruby ships.

Run `init` at the root of the trails app to write `parity.config.ts`:

```sh
pnpm trails-parity init --rails ../my-rails-app
```

It turns on the surfaces the Rails app has files for, and claims in `levels.*.paths` the directories of an engine or pack that has an
`app/`, the `config/routes.rb` and `config/routes/` of any engine or pack, and `app/workers/` and `app/sidekiq/` as jobs. It names the `app/` directories left in the `other` level. A config that you have
edited is kept unless you pass `--force`. Paths are relative to the file:

```ts
import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: "../my-rails-app" },
  port: { root: "." },
  surfaces: ["api", "models", "tests", "deps"],
  levels: {
    models: {
      floor: 80,
      exclude: [{ path: "app/models/legacy_import.rb", reason: "deleted after cutover" }],
    },
    views: { paths: ["app/views/**", "app/helpers/**", "app/components/**"] },
  },
});
```

`name` sets the name the report prints; it defaults to the port's directory.

```sh
pnpm trails-parity                 # one line per surface and level, and the overall share
pnpm trails-parity --level models  # one level's files and items
pnpm trails-parity --surface api --missing   # one surface, listing what is missing
pnpm trails-parity --readiness     # also, the Rails APIs the app calls that trails lacks
pnpm trails-parity plan            # the order to port the models in
pnpm trails-parity plan gems       # which unported gem to port next
pnpm trails-parity plan --all      # every call site, not the first five
pnpm trails-parity gem init rotp   # start a port of a gem in packages/rotp
pnpm trails-parity gem packages/rotp   # how much of the gem that package ports
pnpm trails parity --json          # the same tool, as a trails command
```

Every item is counted in one level, by the path of its Rails file:

| Level         | Rails paths                                                      |
| ------------- | ---------------------------------------------------------------- |
| `schema`      | `db/*schema.rb`, `db/*structure.sql`, `db/*migrate/**`           |
| `models`      | `app/models/**`                                                  |
| `controllers` | `app/controllers/**`                                             |
| `routes`      | `config/routes.rb`, `config/routes/**`                           |
| `views`       | `app/views/**`, `app/helpers/**`                                 |
| `jobs`        | `app/jobs/**`, `app/mailers/**`, `app/channels/**`               |
| `gems`        | `Gemfile.lock`                                                   |
| `config`      | `config/application.rb`, `config/{environments,initializers}/**` |
| `tests`       | `test/**`, `spec/**`                                             |
| `other`       | what no other level claims                                       |

The report ends with what it left out, neither of which changes the score:

- The files it did not read, counted by directory. The files it considers are
  `**/*.rb`, `**/*.rake`, `config/*.yml` and `config/locales/**/*.yml` under the Rails root, without what is under
  `.git`, `bin`, `coverage`, `log`, `node_modules`, `public`, `sorbet`, `storage`, `tmp` and `vendor`. One is
  unread when no level claims it, as `db/seeds.rb`, `config/puma.rb`, a locale or an engine that
  no `paths` names: you have to port or configure those yourself. A file that a level claims and finds nothing in, such as
  one in `spec/support/`, is read.
- The methods it skips, counted by name. Ruby calls them itself, or TypeScript spells them another way, so
  no name in the port can be matched to them: `to_h`, `==`, `inspect`, `self.included`.

`--missing` lists both, and `--json` has them as `unread` and `skippedMethods`.

Long lists are cut short, so that the output of a large app stays readable. A list of call sites,
directories or names on one line shows its first five and `and N more`. `--readiness --missing` shows the 50 most
frequent names of each kind in each level, and the lines of one test file stop at 50. `--all`, which `plan` and `plan gems`
take too, prints everything, and `--json` always has everything.

An app that uses [Sorbet](https://sorbet.org) is read as if its annotations were not there: `sig`, `extend T::Sig`,
`abstract!`, `type_member` and the like are no calls, `T.must(x)`, `T.let(x, …)`, `T.cast`, `T.unsafe`, `T.bind`, `T.absurd`, `T.reveal_type` and `T.assert_type!` are `x`,
`T::Array[X]` is `Array` (and so for `Hash`, `Set` and the like), the `const` and `prop` of a `T::Struct`, or of a class that descends from
one of the app, are readers, and a `T::Enum` is a class with constants. [`scaffold`](#scaffold) writes
both as TypeScript. An app
that defines a top-level `T` or a `sig` method of its own, in any file, is read as written throughout.

The `schema` level also counts the dumps and migrations that `config/database.yml` names
elsewhere (see [Items](#items)).

What is read without any `paths`: `config/database.yml`, the dumps, the names of the migrations, the
`.rake` files under `lib/tasks/`, the `.rb` files under `app/`, `lib/`, `test/`, `spec/`, `config/environments/` and
`config/initializers/`, `config/application.rb`, and the files the `views` level names.
A level's `paths` adds the `.rb` and `.rake` files its globs match anywhere else in the Rails app.
The `deps` surface reads `Gemfile.lock` and prints its summary in place of the
`gems` line. It runs only when you name it or the config's `surfaces` lists it,
and never while the `gems` level is disabled. Each gem your `Gemfile` names is an item.

A level's `paths` replaces its globs, so list the default ones too if you want to keep
them: `models: { paths: ["app/models/**", "packs/*/app/models/**"] }`. A file is read as
its level says: one that `tests.paths` names is compared as tests wherever it is. A glob
that matches no file is listed under its level. Two levels that claim one file are an
error. `floor` makes a run without `--json` exit 1 when the level's share is
lower, unless the level has nothing to count, which the run says instead.
The overall share weighs each level by its item count.

`exclude` (`{ path, item?, reason }`, with `item` as `--level` prints it, such as
`Book#cover_url`) and `disabled` (`{ reason }`) take items out of the count.
Each is debt: the report prints how many there are, and `strict` counts them as
missing. An `exclude` entry that matches no item of its level is listed.

`surfaces` and `floors`, keyed `api`, `tests`, `models`, `schema` and `deps`, are
accepted too: a level that `surfaces` leaves out is `disabled`. A floor of `tests`,
`schema` or `deps` sets its level's `floor` (the higher of the two counts). `floors.api`
and `floors.models` are checked against the surface, not a level: `floors.models` counts
macros only, and `levels.models.floor` counts methods too.

## Rails version

trails ports one version of Rails, and a port is compared with that one. Upgrade the Rails app to it first, while its
own test suite can tell you what broke, and port it afterwards: a port from an older version mixes the
changes of Rails with those of the port. The
[Rails upgrade guide](https://guides.rubyonrails.org/upgrading_ruby_on_rails.html) has the steps for each version.

Every report starts with a line when the app is behind, by its major or minor version in `Gemfile.lock` or by the
`config.load_defaults` of `config/application.rb`:

```text
Rails: this app is on 7.1.3 with load_defaults 7.0, and trails ports 8.1. Upgrade the Rails app first.
```

An app that never calls `load_defaults` is behind too. A version that is computed is not, but the line says that
it could not be read. An app on a newer Rails than trails ports is told so instead. A second line names each
`config/initializers/new_framework_defaults_*.rb` or `new_framework_defaults.rb`, the unfinished part of an upgrade, which the `config` level
does not count. The exit code does not change. `--json` has `rails: { app, ported, loadDefaults }`, where `loadDefaults` is
`null` if it is never called, `"<non-literal>"` if it could not be read, and absent without a `config/application.rb`.

## Floors

`floors` holds the lowest share each surface may have. A run exits 1 when one is
lower, and `--min-<surface> <pct>` overrides it for that run. `--write-floors`
raises the `floors` in `parity.config.ts` to the current shares of the surfaces run,
rounded down to one decimal, and adds those of them not written. `deps` is one only
when you name it or `surfaces` lists it. It never lowers a floor. It needs the config
and its floors written out as literals, with no spread, and does not run with
`--json` or `--level`.

```sh
pnpm trails-parity --surface models --min-models 80
pnpm trails-parity --write-floors
```

## Scaffold

`scaffold` starts a port, or fills in the files a started one lacks. It never
changes a file that exists, so you can run it again at any time:

```sh
pnpm trails-parity scaffold
```

- Each class or module of `app/` and `lib/` with no trails file gets one. A model's
  macros are written out, and those of any concern. A method keeps its Ruby parameters: keywords
  become a trailing options object, whose type also lists the keywords of the method it overrides
  if the two share none (a required keyword is typed as optional where the overridden method requires
  others), a block the last parameter (typed `| object` where a method it overrides, or an override of it,
  has its options object in that place), and what follows a splat a comment,
  since nothing can follow a rest parameter. A method takes `..._rest: unknown[]` if an override of it
  needs more arguments than it has parameters. Each method throws `NotImplementedError("<ruby file>:<line>")`,
  as does each lambda, condition or constant a macro is given.
- An `aasm` block, of a model or of any other class, is written whole: its options, states, events, transitions and callbacks, with a lambda or block that
  throws. A statement the DSL does not have, such as a loop, becomes a `TODO` comment. Its types need
  [`trails-tsc`](../aasm/README.md#types).
- The `include` and `extend` calls of any class are written, such as `include Singleton`. One whose argument is not a
  constant, or that a condition or loop makes, becomes a `TODO` comment.
- An instance method `new` is written as `new()`, and `initialize` as the constructor.
- A method that replaces a property or accessor of a class trails ports, such as `message` of `StandardError`, is
  written as a getter, with a setter when the class also defines the Ruby writer. When it does not, and the member can
  be assigned, the setter passes the value to the superclass, since a getter alone would take the inherited writer
  away. A controller action, a method with parameters, or one that replaces a private member or a property that holds
  a function stays a method, under a `// @ts-expect-error` line that names the member if TypeScript refuses it. That
  line is above the class where TypeScript reports the class, as it does for a static method. An instance property
  that the superclass's constructor sets, such as `params` of `ActionCable::Channel::Base`, hides a getter of that
  name: redeclare the field (`override readonly params = …`) or pass the value to `super(…)` instead. This is read
  from the types of the packages installed in the port, so install them before you run `scaffold`.
- A method that overrides a method of a class trails ports keeps its Ruby parameters too. Ruby does not check them
  against the superclass and TypeScript does, so where it refuses them they are written with the type `any`, and none is
  required: `detailedMessage({ highlight = false }: any = {})`. Where that is refused as well, such as an override of a type
  predicate, the method is under a `// @ts-expect-error` line.
- A macro that a concern calls on the block parameter of `included do |base|`, or on the parameter of
  `def self.included(base)`, is one of its macros.
- A concern is written with `extend(Taggable, Concern)`, and includes its own dependencies after it
  is declared. A concern already ported with an `[included](base)` hook has to be written that way
  too before a scaffolded concern can include it: the hook would run on the concern itself.
- A nested class is written as a static member, `static Scope = class extends ApplicationPolicy.Scope { … }`, when a class
  that its owner descends from, or one that descends from its owner, nests a class of the same name. Any other nested class is a
  top-level export of the file. A class that is already ported is used where it is.
- A `T::Struct` of Sorbet is a class whose constructor takes an object with its fields. A `const` is `readonly`, a
  field that is nilable or has a default is optional, and a default that is not a literal throws when it is needed. A `T::Enum`
  is a `const` object of its values and a type of the same name. A type that is not a scalar, a class of the app, or a
  `T.nilable`, `T.any`, `T::Array` or `T::Hash` of those is `unknown`. A field whose reader the class writes itself
  is kept in `_name`. A class that descends from a struct of the app takes the inherited fields too and passes them to `super`.
  Signatures of methods are not translated.
- A `.rake` file becomes a `.rake.ts` file, which imports `@blazetrails/rake`. Each task is written in its namespaces with its
  description, arguments and prerequisites, in the Ruby order. Names are in kebab-case, arguments in camelCase, and the block
  throws as a method does. A task whose name is not a literal is not written.
- The port's dump of each database (`db/schema.ts`, `db/queue_schema.ts`) is written from
  the Rails one.
- Each migration the port has no version of is written at the path the `schema` level pairs
  with it. A `change`, `up` or `down` that only calls `execute` and the schema methods
  trails declares, with literal arguments, is translated. Any other throws `NotImplementedError`, as a method does.
  `config/` is not written.
- Each test file becomes a file of `it.todo` titles, which the report counts as
  skipped.

An option such as `types: Leafable::TYPES` throws as soon as its model is loaded, so
port those first. So does a regexp JavaScript cannot express, such as one with `(?>`,
`[[:alpha:]]` or a backreference. A superclass or included module is imported from
the package that ports it, or from `@blazetrails/ruby-compat` when it is one of Ruby's own that it ports, such as
`SimpleDelegator` and `Logger::Formatter`. One that is neither in the app nor exported by trails throws too: it is declared as `any` under a
`TODO` comment, which says whether its gem has a port. The block of an
association or attachment is left empty under one. Constants, `attr_*`, the filters of a
controller class, templates and macros that the report does not count are not written. Files
that `exclude` or `disabled` names are left out.

## Port order

`plan` prints the order to port the models in. A model comes after the models it
`belongs_to`, its superclass, the concerns it includes, and both models of each
`through:` association. Models that need each other are one step, marked `port together`, in
which a `belongs_to` target still comes first where it can. A polymorphic association
names no model, so it orders nothing.

In a large app the central models all reach each other, so one step can hold many. A step of more than ten models lists the
links to leave out first: `through:` associations, concerns or `belongs_to`, each with the `file:line` that declares it, also when a file that reopens the model does. Without them the step
splits into parts of ten models or fewer, and its models are in the order that gives. The list is short, but not always the shortest.

Under each model are the files `scaffold` would write for it, and each unported Rails API
it calls, as `--readiness` finds them. `plan` writes no file and no method body: run
`scaffold`, then port the bodies in this order.

## Gem order

`plan gems` prints the order to port the app's `no port` and `partial` gems in. A gem comes
after the unported gems that `Gemfile.lock` says it needs; otherwise the one with the most
call sites outside the tests comes first. A gem
the `Gemfile` does not name is ranked too, as `transitive`, where the app or a ranked gem uses it.
Gems that need each other are one
step, marked `port together`. Under each gem are the unported gems it needs and its call
sites by level. Those in tests are only counted, and do not change the order. A gem that
nothing outside the tests refers to, and that no ranked gem needs, is listed as
`possibly unused`: a gem that is only named in `config/*.yml` or a `Gemfile` is one of these.

A call site is a line that names a constant the gem defines, calls on `self` a method one of
its modules defines and that neither the app, Rails nor a ported gem has, or reads or sets `config.<gem>`. A call of such a
method on a receiver known to be a model, a record or a relation counts too, such as `Book.import([…])` or
`Book.all.union(other)`, except on a relation when `Enumerable` has the method. One on a receiver of unknown type does not.
A constant that several unported gems define counts for the gem named for its root, if the app has that gem, and for each
of them otherwise. A constant
that a covered gem of `Gemfile.lock` defines too is not counted unless it is named for the unported gem, and nor is one that the app
defines in the file it is autoloaded from. Files that `exclude` or `disabled` names are
not read, and excluded gems are left out.

A gem's size is the `.rb` files under its `lib/` and `app/`, without templates, and their
`def`s; `native extension` means that some of it is not Ruby. Its source is the installed gem,
found where RubyGems, Bundler or `vendor/bundle` puts it, or by its path. `--fetch` downloads the missing
ones that come from a gem server, at their locked version, into the directory of the
[cache](#cache); they are read, never run. Without its source, a gem has no size, and only a constant
spelled like its name counts.

## Porting a gem

`gem init <gem>` starts a package that ports a gem of `Gemfile.lock`:

```sh
pnpm trails-parity gem init geared_pagination
```

It downloads the locked version from its gem server, or checks out the locked revision of a git
gem, into `vendor/<gem>/<version>/`, and records the version and sha in `vendor/sources.lock.json`.
The source is read, never run. Later runs reuse it; one that has to download it again stops
if the sha is no longer the recorded one, or if a source already there is not the released one. A path gem is refused, since the app already holds its source.

The package, `packages/geared-pagination/`, holds:

- `package.json`, whose `mirrors` names the gem, version and sha it ports. It takes the versions of
  its dependencies from the app's `package.json`.
- `parity.config.ts`, the package config that trails' own gem ports have, and a `tsconfig.json`.
- A stub for each file of the gem's `lib/` and `app/`, as [`scaffold`](#scaffold) writes them.
- A test file for each test file of the gem, with an `it.skip` for each test. `test_token.rb`,
  `token_test.rb` and `token_spec.rb` all become `test/token.test.ts`. Many gems are
  released without their tests, and `gem init` says so when it finds none.

It never changes a file that exists, so you can run it again to fill in the ones that are missing.
After the app moves to another version of the gem, it fetches that one, and prints what the
`mirrors` entry of `package.json` and the package's `parity.config.ts` need. Add `packages/*` to the app's workspaces, and list
the package in `levels.gems.localPackages` for the `gems` level to count it as ported.

### Scoring a gem port

`gem <dir>` scores the package in `<dir>` against the gem source its `parity.config.ts` names. It
needs no app config, so it also works in a repository that holds only the port. `gem init` runs only in
an app, so copy or commit the gem's source there, at the `rubyRoot` the config names:

```sh
pnpm trails-parity gem packages/geared-pagination
pnpm trails-parity gem packages/geared-pagination --missing   # each incomplete file and what it lacks
```

`api` counts the methods of the gem's `lib/` and `app/`, matched as an app's are: the same file path
and method name, in their trails spelling. The templates of a generator, `generators/**/templates/`, are not read.
`tests` counts its test titles under `test/` and `spec/`, matched to the package's `test/`, and a skipped one is not
ported. A stub counts as a ported method, since only names are compared.

`floors: { api: 80, tests: 60 }` in the package's `parity.config.ts` makes a run exit 1 when a share
is lower. `--write-floors` raises them to the current shares, and never lowers one, as for
[an app](#floors).

The report names the gates it does not run: those that compare the calls, arguments and signatures
of each method, visibility, extra public names, test assertions and committed marks. trails runs
them on its own packages.

### Proposing a port to trails

A port that does not need your app's code can become a `@blazetrails` package:

1. Port what `gem <dir> --missing` lists, or say in the proposal what is left out and why.
2. Save the report: `pnpm --silent trails-parity gem <dir> --json > parity.json`. It holds the `gem`, its
   `version` (the revision of a git gem) and `sha`, the `scores`, the `gatesNotRun`, and each file
   with what it is missing.
3. [Open an issue](https://github.com/blazetrailsdev/trails/issues/new) titled `Adopt <gem>` with
   that file, a link to the package's source, the git URL of the gem, and the gem's license.

A maintainer pins the gem at that version, moves the package into `packages/`, deletes `floors` from its
`parity.config.ts`, which trails' own gates do not accept, and runs the remaining gates, so expect changes to method bodies that already count as ported here.

## Controllers

Besides its methods, each controller and concern lists these items. The public
instance methods of a controller class are its actions.

| Item                                              | Matched by                                                    |
| ------------------------------------------------- | ------------------------------------------------------------- |
| `before_action :set_book, only: [show]`           | the same macro, callback, `only`, `except`, `if` and `unless` |
| `permit book[title]`, `permit book[author][name]` | that key in a `permit` or `expect` on the same `params` key   |

The `after_action`, `around_action`, `skip_*`, `prepend_*` and `append_*` macros
count too. `levels.controllers.filters` adds the app's own, by their Ruby names:
`filters: ["rate_limit"]`. A block or lambda is printed as `{ }` as a callback and
as `…` as a condition; its body is not compared. A list that is not written out
(`before_action(*CALLBACKS)`, `only: ACTIONS`, `permit(*KEYS)`) matches only
another such list in the same place. A key that two methods permit has to be
permitted twice. `permit` on a local counts for the `params` chain the method assigned to it.

## Routes

The `routes` level compares the table `rails routes` prints: verb, path and
`controller#action`. The Rails side is read from `config/routes.rb` and the files it draws,
without running the app; the port's is what loading its `config/routes.ts` draws. That needs
`@blazetrails/actionpack` and `@blazetrails/trailties` in the port. A route that only one
side has, or that goes to another action, counts as not ported. One with another name is
listed with `[name: a → b]` and still counts. A `mount` is one item, its path, named as Rails names it: by its class, or an engine by its
namespace; each `direct`
and `resolve` is one too. The routes in a block of `devise_scope`, `as`, `authenticate`, `authenticated` or `unauthenticated` count as
any other. A constant, a class, a `def`, a `require` and a local that draws nothing are no
items, nor is a condition or a `begin` that holds only these. A line that cannot be read without running it, such as a loop, a
condition, `routes.append` or a gem's macro (`devise_for`), is listed as `unresolved` and counts as not
ported. A block or a condition is one such item and says what it holds: `if ENV["ADMIN"] [not read, 2 routing calls inside]`. The
line of the level counts the routing calls that were not read. `levels.routes.exclude` takes routes:
`{ route: "GET /up", reason: "…" }`, or `/up` for every verb.

## Models

The `models` surface compares the macros each class or module under `app/models/`
calls in its body or its `included` hook: associations (`delegated_type` too),
validations, callbacks, `scope`, `enum`, `delegate`, `include`, attachments,
`has_rich_text`, `has_secure_password`, `has_secure_token`, `store`, `store_accessor`,
`serialize`, `attribute`, `alias_attribute`, `attr_readonly`, `normalizes`, `encrypts`,
`generates_token_for` and `accepts_nested_attributes_for`.
An `include` is also matched by the class's superclass, and by a flattened name
(`ActiveModel::Validations::Callbacks` is `ValidationsCallbacks`).
The port's are read from `static { }` blocks, static initializers, `[included](base)`
hooks and `extend(X, Concern).included(null, function () { })`. Options an enclosing `with_options` / `withOptions` adds
are merged in. No model is imported or run.

Each state and event of an `aasm` block is an item, matched with the `aasm.state(…)` or `aasm.event(…)` of the same name inside
`this.aasm(…)`, also in a condition or loop. Those of a named machine, `aasm(:move)`, are listed as `move.walking`. Options, transitions and callbacks
inside the block are not compared, nor are they macros of the model.

The macro is one item. Each option that differs is one more, named by its trails key, such
as `Book has_many leaves dependent ["destroy" → none]`, and counts as not ported. Rails
option keys, and the values that name a
method or an association, are compared by their trails spelling (`if: :trashed?` is `if:
":isTrashed"`). Column names, `enum` labels and other data have to be the same string. A
validated name, or one that `attribute`, `normalizes` and the like are given, has to be the same
string when it is a column of the model's own table, or of any table when the source does not tell
which is the model's (a concern, an unknown superclass). The table is named as Rails names it,
with an inherited `table_name`, a model parent's prefix or a module's `table_name_prefix`. Other names, such as a virtual
attribute's, may have their trails spelling, as may all of them in an app with no `schema.rb`.

`levels.models.macros` adds the macros of a gem or of the app, by their Ruby names, each
with the option keys to compare; other keys are ignored:

<!-- typecheck:skip -->

```ts
levels: { models: { macros: { acts_as_list: ["scope", "column"], acts_as_paranoid: [] } } },
```

A value that is not written out (a lambda, a constant), a regexp, a range, or a callback given as a block,
is only checked to be there: `--level models` marks such an item `~` and names what was
`by presence only`. A macro the Rails file does not call is listed with `+` and not
counted.

The surface runs unless the config has a `surfaces` list without `models`. A
`scope` is an item of both `api` and `models`.

`levels.jobs.macros` and `levels.other.macros` do the same for the class bodies of those levels, such as a Sidekiq
job's options and the attributes of a serializer:

<!-- typecheck:skip -->

```ts
levels: {
  jobs: { macros: { sidekiq_options: ["queue", "retry"] } },
  other: { macros: { attributes: [], has_many: ["serializer"] } },
},
```

Only a call in a class or module body, or in a block that runs there, is an item, never one in a method. A listed macro that
no class body of the level calls is reported.

## Views

Each file the level's `paths` name, other than a `.rb` one, is one template,
matched by its kebab-case path: `user_books/_side_bar.html.erb` is
`user-books/_side-bar.html.tse` or `.ts`. A `.builder`, `.jbuilder`, `.ruby`,
`.html`, `.raw` or static file (`service_worker.js`) may keep its extension.
`--level views` lists templates, partials, layouts and helpers under their own
headings.

A template with no trails renderer, such as `.haml` or `.slim`, is `blocked` and
names the gem it needs, unless its `.tse` or `.ts` file exists. The methods of a `.rb` file
are listed as helpers only under `app/helpers/`, and otherwise under their file.
`levels.views.extensions` maps an extension to the one the port uses:
`extensions: { haml: "tse" }` counts those files as missing instead.

## Jobs, mailers and channels

The `jobs` level prints one share, then a line each for jobs, mailers and channels.
Besides their methods, it lists these items:

| Sub-level  | Items                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `jobs`     | `queue_as`, `queue_with_priority`, `retry_on`, `discard_on`, `after_discard` and the `enqueue` and `perform` callbacks                       |
| `mailers`  | each option of `default`, `layout`, and the `*_action` and `*_deliver` callbacks                                                             |
| `channels` | `stream_from`, `stream_for`, `stream_or_reject_for`, `periodically` and the `subscribe` and `unsubscribe` callbacks, `on_subscribe` included |

A value that is not a literal prints as `…` and matches only another such value;
the interpolations of `stream_from "user_#{id}"` do the same. The public methods of
mailers and channels are actions, and each mailer action is listed with the views it
renders, which the `views` level counts. `levels.jobs.mailers` (or `jobs`, or
`channels`) takes `disabled: { reason }`, which excludes that sub-level's items:

<!-- typecheck:skip -->

```ts
levels: { jobs: { mailers: { disabled: { reason: "mail is sent by another service" } } } },
```

## Tests

The `tests` level prints one share, then a line for each level that the files under test
belong to: `test/models/` and `spec/models/` are `models`, and `spec/requests/` is
`controllers`. A test of no one level, such as a system test, is `other`.

`levels.tests.framework` is `auto`, `minitest` or `rspec`. By default, a `_spec.rb` file
and any other file under `spec/` that is not a `_test.rb` one is read as RSpec, and the
rest as Minitest. The others read every test file one way.

`spec/models/book_spec.rb` is ported by `test/models/book.test.ts`, or by
`spec/models/book.test.ts` or `.spec.ts`; only by the last two if
`test/models/book_test.rb` has tests too. An example is named by the titles of its groups
and its own, joined with spaces, and matches the `it` whose `describe` titles and own title
join to the same name. `levels.tests.nameJoin: "leaf"` compares only the example's own title:

<!-- typecheck:skip -->

```ts
levels: { tests: { framework: "rspec", nameJoin: "leaf" } },
```

| RSpec                                                 | Counted as                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| `it`, `specify`, `scenario`, also skipped or focused  | one example                                                      |
| `it_behaves_like "sluggable"`                         | its examples, in a group titled `behaves like sluggable`         |
| `it_should_behave_like "sluggable"`                   | its examples, in a group titled `it should behave like …`        |
| `include_examples "sluggable"`, `include_context`     | its examples, in the group that includes them                    |
| `it { is_expected.to be_valid }`, `it "#{x}"`, `it x` | one example, whose code matches any text of a title in its group |
| shared examples that no file of the app defines       | one example, whose code matches any text; none for a context     |

Shared examples are found in the file, or at the top level of any other test file, such
as one in `spec/support/`. Each title of the port counts for one interpolated example, and
only if no other example has that name. An example in a loop is one item. So is each of several examples with
one name: each needs a test of its own in the port. A `def test_*` that a class defines twice counts once, as Ruby runs
only the last.

A Minitest file, `*_test.rb` or `test_*.rb`, or `*_spec.rb` if `framework` is `minitest`, can hold `describe` and `it` (or `specify`) blocks beside
`test "..."` and `def test_*`. An `it` is named by its nesting, as an RSpec example is, with the
class it is in as a group. The other two are named by their own title, wherever they are.

## Config

The `config` level lists two kinds of items:

- Each setting that `config/application.rb`, an environment or an initializer assigns on
  the application's `config`, matched to the same setting, in camelCase, in the TypeScript
  file of that path. `=` compares literal values. `+=`, `||=`, `<<`, `push` and `headers["X"] =`, and values
  that are not literals, are only checked `by presence`.
- Each file in `config/initializers/`, matched by its file name.

A call such as `config.load_defaults 8.1`, the body of a method and the `config` of another
library (`Devise.setup do |config|`) are not read. A block parameter that holds the
application is read only when it is named `app`.

By the manifest `--readiness` uses, a setting that trails has not ported is `blocked` and
names the Rails method, apart from one the port has not set. The manifest knows
`Rails::Application::Configuration` and the class writers of each framework and its `Base`
(`config.active_record.x`); any other setting that is absent is only missing.

`levels.config.exclude` also takes `{ setting, reason }`, for a setting that means nothing
in the port. It excludes that setting in every file:

<!-- typecheck:skip -->

```ts
levels: {
  config: { exclude: [{ setting: "assets.version", reason: "Vite fingerprints the assets" }] },
},
```

## Readiness

`--readiness` reads the calls in the app's Ruby (`app/`, `lib/`, `config/`, `test/`, `spec/`, what the `paths` of a level add,
and `.erb`, `.jbuilder` and `.builder` templates) and resolves them against a manifest
of Rails' methods. It changes no share and no exit code. For each level it prints how
many calls reach Rails, and each unported API with its Rails `file:line`, the number
of calls and where they are. With `--level` or `--missing` it also lists:

- `skipped`: the method has no counterpart under its Rails name, because TypeScript
  spells it another way (`included do`, `test "saves" do`).
- `unresolved`: the receiver is not known, such as a method or block parameter.
- `undefined`: the receiver is known, but the app, Rails and Ruby define no such method
  on it. It is usually a local of a partial or a method a gem adds.

- `coveredGems` and `unportedGems`: the receiver is a constant of a gem, such as `I18n.t` or `Stripe::Charge.create`. The
  first are the gems trails covers, with those in `levels.gems.exclude` and `levels.gems.localPackages`, the second those with no port. The count says who the calls go to and nothing about whether a
  port has the method: [`gem <dir>`](#scoring-a-gem-port) says that. A constant the app defines is the app's. A gem
  of `Gemfile.lock` named `turbo-rails` or `concurrent-ruby` has the constant `Turbo` or `Concurrent`. A constant that shares
  only its first word with a gem of `Gemfile.lock` counts for that gem when the gem has no port, and stays unresolved otherwise.

  A method that a class or module of a gem trails ports gives, if the app's `Gemfile.lock` has the gem, is a call to that gem:
  `authorize` after `include Pundit::Authorization`, `kept` after `include Discard::Model`, and `state` in an `aasm`
  block. A class that descends from a gem's class, such as `Devise::SessionsController`, has the Rails methods it inherits.
  The app's own method of the same name wins.

  In the specs of an app with `rspec-core`, so are the methods and matchers of RSpec and rspec-rails, and `create`, `build`
  and the like with `factory_bot`. A spec has the methods of its `type:`, such as `get` in one of `type: :request`, and of its directory, such as `requests/`, unless each outermost group of the file has a literal `type:`. A name that a file defines with `let`, `subject` or `def` is the file's own.

The files of the `schema` level are not read for readiness: their calls are the schema itself, which that level compares. The
columns of each dump, `db/schema.rb` or `db/structure.sql`, are attributes of its models. A table of a `structure.sql` that the
parser cannot read is listed under `unknown columns`, and so is a dump whose dialect is not known.

The `app/` of an engine that a level's `paths` claim is read as the app's own: its models are records, its controllers have
`params`, and its views have the helpers. Its `config/routes.rb` defines route helpers when the `paths` of `routes` claim it.

A receiver is known when it is `self`, a constant, a literal, or a chain from one that
returns a relation, a record, a request object, or what `Rails.logger`, `Rails.env`,
`Rails.root` or `Rails.cache` holds. An association returns its model, or a relation of it.
A method of the app returns what its last line does. A local or instance variable has the
type of its call when its method assigns it once; an instance variable the method does
not assign, when its class does. The columns of `db/schema.rb`, what an `enum`, an
`attribute`, an attachment or a rich text defines, and the route helpers of
`config/routes.rb` are known methods, with the files it draws and the concerns it uses;
helpers that a gem's macro adds are not, except what Devise defines for a literal `devise_for`, such as `current_user`.
The methods a gem trails ports includes in Rails' own classes when they load, such as Devise's `sign_in` in a controller
or `devise` in a model, are calls to that gem when `Gemfile.lock` has it. Not known is the helper of an engine mounted without
`as:`, whose name is set in the engine.
Plural names need `@blazetrails/activesupport` in the port. The names of tables, associations
and mounted apps follow the acronyms of `config/initializers/inflections.rb`, and those of
tables, associations and route helpers its `plural`, `singular`, `irregular` and `uncountable`
rules. A rule that is not written with literals, or whose RegExp has no JavaScript form
(`/(?i)gizmo$/`), is not read. An
excluded file or level is not read.

The package ships the manifest, built at its release for the Rails version that release
ports, so no copy of Rails and no network are needed. `readiness: { manifest: "path.json" }`
in the config names another. In the trails repository, `pnpm parity:app --manifest` writes
it from the outputs of a whole `pnpm parity:api` run.

## Cache

What is read from each Ruby and TypeScript file is kept, keyed by the file's
content and the versions of this tool, Ruby and Prism, so a run parses only the
files that changed. Entries no run has used for 14 days are dropped. The cache is
one file per app, in `parity-cache/app/` in the git directory (which worktrees
share), or `tmp/cache/app-parity.json` in the trails app where there is no git
directory. It is safe to delete.

## Items

Items are found the same way in every level:

| Surface  | Rails side                                      | trails side                                     |
| -------- | ----------------------------------------------- | ----------------------------------------------- |
| `api`    | each `def` and `scope` under `app/` and `lib/`  | the member of that name in the file it ports to |
| `models` | each macro an `app/models/` class body calls    | the same call in the class it ports to          |
| `tests`  | each `test "…"`, `def test_*` and RSpec example | the `it` / `test` title in the file it ports to |
| `schema` | each statement and column of a dump             | the same one in its `schema.ts`                 |
|          | each migration                                  | the migration of that version                   |
| `deps`   | each gem the `Gemfile` names                    | the `@blazetrails/*` package that ports it      |

A class or module with no such item of its own, such as `class PageNotFound < StandardError; end`, is one item of `api`, of kind
`class` in `--json`. Any export of its name in the file matches it: a class, `const`, interface, type or enum. A module that only
holds other constants is not an item. A model with only macros is one when the config's `surfaces` leaves out `models`, which counts those. `gem <dir>` does not count these.

A nested class such as `BookPolicy::Scope` is matched by a class in a static member, `static Scope = class { … }`, by one that
`constSet(BookPolicy, "Scope", Klass)` puts there in the same file, or by a top-level class of the file.

A `task`, `multitask` or `Rake::Task.define_task` of a `.rake` file under `lib/tasks/` is one item of `api`, named with its namespaces (`books:import`). It is
matched by the `task` of that name in the `.rake.ts` file it ports to, whose names may be in camelCase. One whose
name is not a literal is `unresolved`. An engine's tasks are read when the `paths` of a level claim them.

Methods a macro generates (`attr_*`, `delegate`, associations, `enum`) are not
counted by `api` on either side.

The `schema` surface compares two dumps, not two databases: `db/schema.rb` and the
`db/schema.ts` that `ar db:schema:dump` writes. Each other database of the app
(`db/queue_schema.rb`) is compared with its own dump (`db/queue_schema.ts`).
`levels.schema.databases` maps a Rails database name to the port's where they differ:
`databases: { stats: "statsSync" }` reads `db/statsSync_schema.ts` for
`db/stats_schema.rb`. Each migration is an item too, matched by its version within its
database's directory (`db/migrate/`, `db/queue_migrate/` or `db/queue-migrate/`);
`levels.schema.migrations: false` leaves migrations out.

Where the Rails app has a `config/database.yml`, its databases, with their `migrations_paths` and `schema_dump`, are
taken from the environments of that file instead of from file names. Replicas,
`database_tasks: false` and `schema_dump: false` are honoured, and a migration directory of
any name is paired with the port's directory of the same path or database. A dump or
migration that no database there names is not counted, unless a glob you add to
`levels.schema.paths` matches it. The file's ERB is not run: where it decides one of these
keys, or whether a database exists, the `schema` line says so, and what that would name is
not counted. Where another environment gives the key as a literal, or has the database for certain, nothing is said. A file that names no environment without its ERB is reported, and the app is
read by file name.

Dumps and migrations that only the port has are listed with `+`. Of a dump, its items are the schema version
and each table, column, index, foreign key, extension and other statement. One
that both sides have with different options is listed with them, such as
`users.role [null: false → true]`, and counts as not ported. Order, comments and
the names of indexes and constraints are not compared.

An app that keeps `db/structure.sql` instead has it parsed, without a database, and
compared with the port's `db/schema.ts` in the same way. The dialect is the `adapter` or
`url` of that database in `config/database.yml`; `levels.schema.structureSqlDialect`
(`"postgresql"`, `"mysql"` or `"sqlite"`) overrides it. A statement the parser does not
read, such as a function, a trigger or a view, is listed as `unread: CREATE FUNCTION …` and
counts as not ported, and so is the collation of an index column, which `schema.rb` cannot hold. Parentheses in a check constraint that do not
change its meaning are ignored, since `pg_dump` adds its own.

An unversioned `ActiveRecord::Schema.define` is read as the Rails version in
`Gemfile.lock` reads it. Reading `db/schema.ts` needs
`@blazetrails/activerecord-cli` in the port, and a schema with foreign keys,
`create_join_table` or `t.references` needs `@blazetrails/activesupport`. The tables and columns
these name follow the rules of `config/initializers/inflections.rb`.

`deps` ends with the gems to upgrade in the Rails app before the port, each ported gem whose locked version is older by a
major or minor version than the one trails ports. The gems that are newer in the app are listed apart, since no upgrade
helps them. `--json` has the same as each gem's `direction`, `older` or `newer`.

`deps` puts each gem in one of these groups:

- `ported`: a trails package ports it. A gem ported only inside a trails example
  app is listed as not on npm.
- `ported (local)`: `levels.gems.localPackages` maps it to a package directory, relative to
  the port: `{ rotp: "packages/rotp" }`. The `mirrors` of its `package.json` has to name the gem,
  unless it is a path gem. Its line shows the package's [scores](#scoring-a-gem-port), or why it has none; they
  do not change what the `gems` level counts.
- `partial`: a trails package ports it, but lacks some of its methods. Files the package
  leaves out on purpose do not make it partial; `--missing` lists them as `excluded by design`. Nor do
  the methods of another gem the package ports.
- `framework`: it is part of Rails. It counts as ported even where its package lacks some
  methods, which `--missing` counts.
- `not-needed`: it is Ruby tooling, or something else does its job, such as
  `@blazetrails/rackup` for `puma`. A gem that only covered gems require is here
  too, and so is one that `levels.gems.exclude` names: `{ gem: "bootsnap", reason: "…" }`.
- `no port`: nothing covers it.

`partial` and `no port` count as not ported. The gems that others require are listed with
`--missing` and not counted.

It reports drift where the lockfile's major or minor version is not the ported
one. `lib/gem-registry.json` is generated by `pnpm build` from each package's
`mirrors` field and `vendor/sources.ts`; `lib/gem-not-needed.json` is kept by hand. There, a name that ends in `*`
covers each gem with that prefix that neither file names, and `null` marks one of those that is not covered. A gem of Ruby's standard library is covered by
`@blazetrails/ruby-compat`, and the reason `--missing` prints says what that lacks.

The package also holds the Ruby to TypeScript naming rules and the test-title
extractor that `@blazetrails/parity` uses. It ships its TypeScript source, which
the `trails-parity` command loads through `tsx`.
