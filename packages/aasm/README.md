# @blazetrails/aasm

States, events, guards and callbacks for TypeScript classes and Active Record models. It is the
port of the Ruby [aasm](https://github.com/aasm/aasm) gem 6.0.0.

**Await every question about an event.** `mayRun()` returns a promise, because a guard may ask
the database, and a promise is always truthy:

<!-- typecheck:setup
import type { AASMMethods } from "@blazetrails/aasm";
declare const job: AASMMethods<{ state: "sleeping" | "running"; event: "run" }>;
-->

```ts
if (await job.mayRun()) {
  await job.runBang();
}
```

`trails-tsc` reports both `if (job.mayRun())` and `if (!job.mayRun())` as errors. Plain `tsc`
reports the first, when the class is [typed](#types).

## Install

```sh
pnpm add @blazetrails/aasm
```

## Example

```ts
import { AASM } from "@blazetrails/aasm";
import { include } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/activerecord";

export class Job extends Base {
  static {
    include(this, AASM);

    this.aasm({ timestamps: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: "warmUp" });
      aasm.state("cleaning");

      aasm.event("run", { afterCommit: "notifySomebody" }, (event) => {
        event.before((job) => job.log("Preparing to run"));
        event.transitions({ from: "sleeping", to: "running", guard: "hasCapacity" });
      });
    });
  }

  log(message: string) {
    console.log(message);
  }
}

const job = new Job();
job.isSleeping(); // true
await job.mayRun(); // true when hasCapacity() is
await job.run(); // changes the state in memory
await job.runBang(); // and saves it, in a transaction
await job.runWithoutValidationBang(); // and skips validations
job.aasm().currentState; // "running"
Job.running(); // a scope
Job.STATE_RUNNING; // "running"
```

A refused event raises `InvalidTransition`, or returns `false` with `whinyTransitions: false`.

A plain class works the same way, with the import of `include` from
`@blazetrails/ruby-compat/include`. It has no scopes, and `runBang()` saves nothing.

`trails generate aasm Job [column]` writes the migration and adds an empty block to the model.

## What is async

| Async                                                  | Synchronous                             |
| ------------------------------------------------------ | --------------------------------------- |
| `run()`, `runBang()`, `runWithoutValidationBang()`     | `isRunning()`                           |
| `aasm().fire("run")`, `aasm().fireBang("run")`         | `aasm().currentState`, `.humanState`    |
| `mayRun()`, `aasm().mayFireEvent("run")`               | `aasm().states()`, `aasm().events()`    |
| `aasm().permittedTransitions()`                        | `Job.running()` and the other scopes    |
| `aasm().states()` and `.events()` with `permitted` set | `Job.aasm().states`, `.statesForSelect` |

Guards and callbacks may be async. They are awaited one at a time, in order.

**The initial state's `beforeEnter` and `afterEnter` must be synchronous**, because they run when
the record is built. One that returns a promise there raises `ArgumentError`.

## Differences from the gem

| Ruby                                        | trails                                                   |
| ------------------------------------------- | -------------------------------------------------------- |
| `aasm column: :state do … end`              | `this.aasm({ column: "state" }, (aasm) => { … })`        |
| `transitions from: :sleeping, to: :running` | `event.transitions({ from: "sleeping", to: "running" })` |
| `before { log }`                            | `event.before((job) => job.log())`                       |
| `may_run?`, `running?`                      | `mayRun()`, `isRunning()`                                |
| `run!`, `run_without_validation!`           | `runBang()`, `runWithoutValidationBang()`                |
| `job.aasm.fire(:run)`                       | `job.aasm().fire("run")`                                 |
| `Job.aasm.states_for_select`                | `Job.aasm().statesForSelect`                             |

- **State and event names keep the spelling you give them**, because they are stored as data. The
  methods made from them are camelCase: the state `first_gear` gives `isFirstGear()`.
- **A block or callback gets its object as the first argument.** The event's arguments follow:
  `(job, ...args) => {}`. `job` has the type of the class `aasm` is called on. Give an event
  argument its type yourself: `(job, by: User) => {}`.
- **An event replaces your own method of the same name**, wherever the class defines it, and logs
  a warning. In Ruby a method defined below the `aasm` block wins. To override `run()`, define it
  in a subclass or assign it to the prototype after the block.
- **A plain subclass copies its parent's machine when it is first used**, not when it is defined,
  because JavaScript does not tell a class about its subclasses. What you add to the parent before
  then reaches the subclass too. An Active Record model copies it when it is registered.
- **`afterCommit` always waits for the outermost transaction.** The gem needs
  `after_commit_everywhere` for that.
- **An `error` callback must return a truthy value** to swallow the error, as in the gem. A
  function that returns nothing lets the error through.
- **Sequel, Mongoid, Dynamoid, NoBrainer, Redis and RubyMotion are not supported.**

## Two events at once

Two records may fire events at the same time. Each keeps its own failed guards and its own
skipped validations.

Two events on **one** record at once are not refused, as with two threads in Ruby: after
`Promise.all([job.run(), job.run()])` both may succeed. For rows that several processes change,
use `requiresLock`. It reloads the row under a lock first, so the second event is refused:

<!-- typecheck:skip -->

```ts
this.aasm({ requiresLock: true }, (aasm) => { … });
```

## Types

A model checked with `trails-tsc` needs nothing when the app's `package.json` lists
`@blazetrails/aasm`: the names are read from the block. Elsewhere, and for names that are not
string literals, `AASMMethods` spells them out:

```ts
import { AASM, type AASMClass, type AASMMethods } from "@blazetrails/aasm";

interface Job extends AASMMethods<{
  namespace: "print"; // optional: isPrintRunning(), runPrint()
  state: "sleeping" | "running";
  event: "run";
}> {}

class Job {
  declare static aasm: AASMClass["aasm"];
}
```

A class with several machines extends one `AASMMethods` for each. `AASMClassMethods` has the
scopes and `STATE_*` constants.

## Testing your machines

`@blazetrails/aasm/rspec` adds the gem's four matchers to Vitest. Await all but `toHaveState`:

<!-- typecheck:setup
import type { AASMMethods } from "@blazetrails/aasm";
declare const job: AASMMethods<{ state: "sleeping" | "running"; event: "run" }>;
-->

```ts
import "@blazetrails/aasm/rspec";
import { expect } from "vitest";

expect(job).toHaveState("sleeping");
await expect(job).toAllowEvent("run", { with: ["fast"] });
await expect(job).toAllowTransitionTo("running");
await expect(job).toTransitionFrom("sleeping", { to: "running", onEvent: "run" });
```

Each takes `on` to name a machine. `@blazetrails/vitest-matchers/state-machines-rspec` also defines
`toHaveState` and `toTransitionFrom`, so a test file imports one or the other.

`@blazetrails/aasm/minitest` has the same checks as functions: `assertHaveState`,
`assertEventAllowed`, `assertTransitionToAllowed`, `assertTransitionsFrom`, and a `refute` form of
each.
