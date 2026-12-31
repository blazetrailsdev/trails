---
title: Testing Trails Applications
description: How a trails application's tests are laid out, run on Vitest, load fixtures, and test models, controllers, integration flows, system flows, views, mailers, jobs and channels.
---

# Testing Trails Applications

> **See also:** [Guides index](./index.md) ·
> [Trails Routing from the Outside In](./routing.md) ·
> [trailties package](/api/@blazetrails/trailties/README) ·
> [actionpack package](/api/@blazetrails/actionpack/README) ·
> [activesupport package](/api/@blazetrails/activesupport/README) ·
> [vitest-matchers package](/api/@blazetrails/vitest-matchers/README)

A new trails application comes with a test directory, a test database and
generators that write a test beside every model, controller and mailer they
create. This guide covers:

- Where tests live and how `trails test` runs them.
- Assertions, fixtures and test transactions.
- Model, functional, integration and system tests.
- Testing views, mailers, jobs and Action Cable.
- Parallel testing and time-dependent code.

## Introduction

Tests run on [Vitest](https://vitest.dev). A test file is an ordinary Vitest
module: `describe` and `it` come from `vitest`, and a trails test case class
(`ActiveSupport.TestCase`, `IntegrationTest`, `SystemTestCase` …) supplies
the Rails setup and assertions to each test.

## Test Setup

### Test Directories

`trails new` writes a `test/` directory laid out as Rails' is:

<!-- typecheck:skip -->

```sh
test/
  application-system-test-case.ts
  channels/
  controllers/
  fixtures/
  helpers/
  integration/
  jobs/
  mailers/
  models/
  system/
  test-helper.ts
```

File names are kebab-case, as ruled in
[`CLAUDE.md` § "Fidelity is the job"](https://github.com/blazetrailsdev/trails/blob/main/CLAUDE.md#fidelity-is-the-job).
`test-helper.ts` is imported by every test and is where shared setup belongs.

### The Test Environment

Tests run with `TRAILS_ENV=test`, configured by `config/environments/test.ts`,
against the database named under `test` in `config/database.yml`. That
database is rebuilt from the schema and emptied between runs, so never point
it at data you need.

### Writing Your First Test

`trails generate model Article title:string` writes
`test/models/article.test.ts`. A test is an `it` block; a test case class gives
it the Rails assertions:

<!-- typecheck:skip -->

```ts
import { describe, it } from "vitest";
import { Article } from "../../app/models/article.js";
import "../test-helper.js";

describe("ArticleTest", () => {
  it("should not save article without title", async () => {
    const article = new Article();
    expect(await article.save()).toBe(false);
  });
});
```

Saving and validating are async, so the test is too.

#### Your First Failing Test and Reporting Errors

Run it before the validation exists and Vitest reports the failing
expectation with its file and line. An error raised inside the test is
reported with its stack, and the test counts as failed.

### Assertions

Minitest's built-in assertions port to Vitest's `expect`, as the table in
[CONTRIBUTING.md § "Porting a Minitest assertion"](https://github.com/blazetrailsdev/trails/blob/main/CONTRIBUTING.md#porting-a-minitest-assertion)
lists: `assert_equal` is `toEqual`, `assert_nil` is `toBeNull`, and so on.
Where Vitest's matcher gives the wrong answer for a Ruby value — `toBeTruthy`
on `0` or `""` — [vitest-matchers](/api/@blazetrails/vitest-matchers/README) supplies one
that follows Ruby truthiness.

### Trails-Specific Assertions

The Rails assertions keep their names, camelCased, on the test case:
`assertDifference` and `assertNoDifference` measure an expression around a
block, `assertChanges` checks a value moves, and `assertResponse`,
`assertRedirectedTo` and the routing assertions check a controller's answer.
Each is async when its block is.

### The Trails Test Runner

`trails test` runs the suite, or the files and line numbers it is given:

<!-- typecheck:skip -->

```sh
pnpm trails test
pnpm trails test test/models/article.test.ts
pnpm trails test test/models/article.test.ts:6
pnpm trails test:system
```

`trails test` skips system tests; `test:system` runs them.

## The Test Database

### Maintaining the Test Database Schema

Before the run, `trails test` loads `db/schema.ts` into the test database if
migrations are pending, so a test sees the same tables development does.

### Fixtures

Fixtures are sample rows, one YAML file per table under `test/fixtures/`,
loaded before each test:

<!-- typecheck:skip -->

```yaml
# test/fixtures/articles.yml
welcome:
  title: Welcome to trails
  body: Hello world
```

A fixture file may also be a `.ts` module, as ruled in
[packages/activerecord/CLAUDE.md](https://github.com/blazetrailsdev/trails/blob/main/packages/activerecord/CLAUDE.md#fixtures-load-from-ts-modules-as-well-as-yaml-fixturesetfile).
ERB in a fixture is TSE in trails. A fixture refers to another by its label
(`author: david`), and the label is hashed into a stable id.

#### Fixtures Are Active Record Objects

The test case reads a fixture back as a record by its table and label, so
`articles("welcome")` is a loaded `Article`.

### Transactions

Each test runs inside a transaction that is rolled back when it finishes, so
one test's writes never reach the next. A test that needs real commits —
for code that runs after commit, or across connections — opts out with
`useTransactionalTests = false` on its test case class.

## Model Tests

A model test extends `ActiveSupport.TestCase` (or the app's
`ActiveRecord`-aware subclass in `test-helper.ts`) and exercises
validations, scopes and methods directly.

## Functional Tests for Controllers

A controller test drives the controller through the full stack. Generated
ones extend `IntegrationTest`, and reach the test case through Vitest's test
context:

```ts
import { describe, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";

class ArticlesControllerTest extends IntegrationTest {}

describe("ArticlesControllerTest", () => {
  it<{ testCase: ArticlesControllerTest }>("should get index", async ({ testCase: t }) => {
    await t.get("/articles");
    t.assertResponse(":success");
  });
});
```

### HTTP Request Types

`get`, `post`, `patch`, `put`, `delete` and `head` each take a path and an
options object with `params`, `headers`, `env` and `xhr`. `xhr: true` sends
the request as a `fetch` from the page would.

### Testing Other Request Objects

After a request, `t.request`, `t.response`, `t.session`, `t.cookies` and
`t.flash` hold its state, so a test checks a flash notice with
`expect(t.flash.get("notice")).toBe("Article created")`.

### Setting Headers

`headers` in the request options sets HTTP headers, and `env` sets Rack
environment keys directly.

## Integration Testing

An integration test follows a flow across controllers: sign in, create an
article, follow the redirect. `followRedirectBang()` (Rails' `follow_redirect!`) follows the last response's
redirect, and `IntegrationTest` keeps the session between requests in one
test. Generate one with `trails generate integration_test user_flows`.

## System Testing

A system test drives a real browser. trails runs it on Vitest and Playwright
rather than Capybara and Selenium, as ruled in
[packages/actionpack/CLAUDE.md](https://github.com/blazetrailsdev/trails/blob/main/packages/actionpack/CLAUDE.md#system-testing-runs-on-vitest-systemtestcase-systemtesting).
The generated base class picks the browser and screen size:

```ts
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";

export class ApplicationSystemTestCase extends SystemTestCase {
  static {
    this.drivenBy("playwright", { screenSize: [1400, 1400] });
  }
}
```

A test drives the browser through the Playwright `Page` that `await
t.page()` answers; trails does not port Capybara's DSL. A failing system test saves a screenshot under
`tmp/screenshots/`, and `takeScreenshot()` saves one on demand. A test for
a mobile layout passes a smaller `screenSize` in its own subclass.

## Test Helpers

Helpers shared across tests go in `test/test-helper.ts`, or in modules under
`test/test-helpers/` that it imports. Import them eagerly there so every
test case class sees them.

## Stubbing a Module

Where a Rails test writes `Weather.stub(:forecast, "sunny")`, spy on the
module's namespace. The booted application reads the same module, so its
controllers and models call the stub too:

<!-- typecheck:skip -->

```ts
import { afterEach, it, vi } from "vitest";
import * as weather from "../../services/weather.ts";

afterEach(() => vi.restoreAllMocks());

it("shows the forecast", async () => {
  vi.spyOn(weather, "forecast").mockReturnValue("sunny");
  // drive a request through the app
});
```

A call from inside the same module does not go through the namespace, so it
still reaches the real function. A package Vitest loads from `node_modules`
without transforming it cannot be spied on this way.

`vi.mock` replaces a module only for files imported after it. It reaches the
application in a generated app, where each test file imports `test-helper.ts`
and Vitest runs `vi.mock` before that import. It does not when `test-helper.ts`
is listed in Vitest's `setupFiles`, because setup files boot the application
before the test file runs. Use `vi.spyOn` there.

## Testing Views

`ActionView.TestCase` renders a template or partial without a request, and
`assertSelect` / `assertDomEqual` check the HTML it produced. DOM assertions
parse HTML5 only, as ruled in
[packages/actionpack/CLAUDE.md](https://github.com/blazetrailsdev/trails/blob/main/packages/actionpack/CLAUDE.md#dom-testing-is-html5-only-railsdomtestingdefault_html_version).
A helper test calls the helper directly on the test case.

## Testing Mailers

`ActionMailer.TestCase` builds a message from a mailer action and asserts on
its headers and body. In the test environment the delivery method is `test`,
which collects sent mail in `ActionMailer.Base.deliveries`.
`assertEmails`, `assertEnqueuedEmails` and `assertEnqueuedEmailWith` check
that code under test sent mail. See
[Action Mailer Basics](./action-mailer-basics.md).

Import `@blazetrails/actionmailer/test-case` after `test-helper.ts`, as a
generated mailer test does. That import defines `ActionMailer.TestCase`, so it
sees every module `test-helper.ts` included into `ActiveSupport.TestCase`.

## Testing Jobs

`ActiveJob.TestCase` is defined the same way, by importing
`@blazetrails/activejob/test-case` after `test-helper.ts`.

`ActiveJob.TestHelper` provides `assertEnqueuedJobs`, `assertEnqueuedWith`,
`assertPerformedJobs` and `performEnqueuedJobs`. A job's `perform` is
async, as ruled in
[packages/activejob/CLAUDE.md](https://github.com/blazetrailsdev/trails/blob/main/packages/activejob/CLAUDE.md#a-jobs-perform-and-enqueue-are-async-perform_now--perform_later),
so these assertions await their block. `assertRaises` checks that a job
raises.

## Testing Action Cable

`ActionCable.Connection.TestCase` exercises a connection's `connect` with
cookies and headers. `ActionCable.Channel.TestCase` subscribes to a channel
and checks `transmissions` and streams. `assertBroadcasts` and
`assertBroadcastOn` check broadcasts made from a model, job or controller.
See [Action Cable Overview](./action-cable-overview.md).

## Running Tests in Parallel

A generated app runs its test files in parallel, with a worker for each
processor. Its `test/global-setup.ts` turns this on, where a Rails app's
`test_helper.rb` calls `parallelize(workers: :number_of_processors)`:

```ts
import { parallelize, shutdown } from "@blazetrails/trailties/test-unit/parallelize";
import type { TestProject } from "vitest/node";

export async function setup(project: TestProject): Promise<void> {
  // ...boot the app and load its schema...
  await parallelize(project);
}

export async function teardown(): Promise<void> {
  await shutdown();
}
```

Choose the number of workers and the kind of worker in `vite.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    maxWorkers: 2,
    pool: "forks",
  },
});
```

Vitest hands out test files, where Rails hands out single tests, so the tests
of one file always run one after another.

Tests run in parallel only when the test files contain more than
`config.activeSupport.testParallelizationThreshold` tests, which is 50. Below
that, one worker runs every file. The count is of the `it` and `test` calls
written in the files, taken before running them, so tests generated in a loop
count once. Setting `PARALLEL_WORKERS` sets the number of workers and skips the
threshold:

```bash
PARALLEL_WORKERS=15 bin/trails test
```

With `pool: "forks"`, the default, each worker gets its own database,
named after the test database with the worker's number added.

To set up more in each worker, such as a directory of its own, call
`parallelizeSetup` and `parallelizeTeardown` in `test/test-helper.ts`, after the
import of `test-help`. Each block gets the worker's number, counted from 0, and
is awaited:

```ts
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/activesupport/test-case";

TestCase.parallelizeSetup(async (worker) => {
  await FileUtils.mkdirPAsync(`tmp/uploads-${worker}`);
});

TestCase.parallelizeTeardown(async (worker) => {
  await FileUtils.rmRfAsync(`tmp/uploads-${worker}`);
});
```

The setup blocks run before the first test, and the teardown blocks before the
worker's process ends. By default Vitest starts a new process for each test
file, so the blocks run again, with the same number, for the next file that
worker takes: write a setup block that can run twice. With `isolate: false` a
worker keeps its process, and they run once. They do not run when the tests are
not parallel, or with `pool: "threads"`.

`TestCase.parallelizeBeforeFork` registers a block that runs once, before the
worker databases are built and the workers start. Call it in
`test/global-setup.ts`, before `parallelize`. A `parallelizeTeardown` block
registered there runs once after all the workers have ended, and gets no worker
number.

Set `config.activeSupport.parallelizeTestDatabases = false` to manage the
databases yourself, for example to give each worker its own copy of one database
while the others stay shared:

```ts
import { Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks";
import { TestCase } from "@blazetrails/activesupport/test-case";

TestCase.parallelizeSetup(async (worker) => {
  const dbConfig = Base.configurations().configsFor({ envName: "test", name: "primary" })!;
  dbConfig._database = `${dbConfig.database}_${worker}`;
  await DatabaseTasks.reconstructFromSchema(dbConfig);
  await Base.establishConnection();
});
```

With `pool: "threads"`, the workers share one database, as
Rails' threaded mode does, but no memory: each worker thread loads the app
again. No other pool is supported.

Running `vitest` directly, as the generated `test` script does, works the same
way. To run the files one at a time whatever their number, set
`fileParallelism: false` or pass `--no-file-parallelism`; `PARALLEL_WORKERS`
overrides both.

## Continuous Integration

A CI job runs `pnpm trails test` and `pnpm trails test:system`. `trails new`
writes a GitHub Actions workflow, `.github/workflows/ci.yml`, as a starting
point.

## Testing Time-Dependent Code

`travelTo`, `travel` and `freezeTime` from `ActiveSupport.Testing.TimeHelpers`
stop or move the clock for the rest of a test, or for a block, and
`travelBack` restores it:

```ts
import { it } from "vitest";
import { freezeTime, travelBack } from "@blazetrails/activesupport/testing/time-helpers";

it("runs with the clock stopped", () => {
  freezeTime({}, () => {
    // Time.now answers the same instant for the whole block.
  });
});

it("stops the clock around async work", async () => {
  freezeTime();
  try {
    await Promise.resolve();
  } finally {
    travelBack();
  }
});
```

The block form runs its block synchronously, as Rails' `freeze_time` yields
once. Code under test that awaits, such as `Article.create`, goes between a
blockless `freezeTime()` and `travelBack()`.
