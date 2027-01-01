# @blazetrails/state-machines-audit-trail

Writes a row for every transition of an Active Record model's state machine. A port of the
[state_machines-audit_trail](https://github.com/state-machines/state_machines-audit_trail) gem 4.1.0,
over [`@blazetrails/state-machines-activerecord`](../state-machines-activerecord/README.md).

## Install

```sh
pnpm add @blazetrails/state-machines-audit-trail
```

## Example

```ts
import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-audit-trail";

export class SubscriptionStateTransition extends Base {}

export class Subscription extends Base {
  static {
    extend(this, MacroMethods).stateMachine("state", { initial: "trial" }, (machine) => {
      machine.auditTrail({ context: "reason" });
      machine.event("activate", (event) => event.transition({ trial: "active" }));
    });
  }

  reason() {
    return "signed up";
  }
}
```

The rows go to the model named after the class and the attribute, here
`SubscriptionStateTransition`. Generate it with
`trails g state-machines:audit-trail Subscription`, after importing
`@blazetrails/state-machines-audit-trail/audit-trail/trailtie` in the application.

A row is written by the save that writes the state, in the same database transaction. If it
cannot be written, the save raises `RecordNotAudited` and the transition is undone.

## Options

- `class`: the transition model.
- `ownerClass`: the class that has many transitions.
- `context`: one or more methods, each stored in the column of its name. A method that takes an
  argument gets the transition. It may be async.
- `initial`: `false` skips the row for the initial state.
- `if`: a method or function. A row is written only when it answers true.
- `as`: the name of a polymorphic association on the transition model.

## Types

`trails-tsc` types the association that `auditTrail` adds, here `subscriptionStateTransitions`,
in an app whose `package.json` lists this package, `@blazetrails/state-machines` and
`@blazetrails/state-machines-activerecord`. A `class` is read when it is the name of a model that
the file declares or imports by name. Declare the association by hand when `class` is anything
else, such as a default or renamed import, or when you give an `ownerClass`. An association that
the model or its superclass declares is left as it is. A machine that a concern's `included` hook
declares is typed on the model too, unless two models of the app share the name of its `class`.

## What is async

`machine.auditTrail()` is synchronous: it only sets the machine up. The rows are written by the
save, so awaiting the event (`await subscription.activate()`) awaits them. A `context` method or
an `if` may be async, and is awaited.

## Differences from the gem

- `audit_trail context: :reason` is `machine.auditTrail({ context: "reason" })`.
- `class` takes the transition model itself, never its name. Without it, the default model is
  looked up when the first row is written, not when the class loads.
- The generator is `state-machines:audit-trail`, where the gem has `state_machines:audit_trail`.
- The application imports the trailtie itself.
