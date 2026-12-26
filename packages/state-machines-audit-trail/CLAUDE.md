# state-machines-audit-trail — Claude guide

Rules that bind only inside `packages/state-machines-audit-trail`. The core's rules in
[packages/state-machines/CLAUDE.md](../state-machines/CLAUDE.md) and Active Record's in
[packages/state-machines-activerecord/CLAUDE.md](../state-machines-activerecord/CLAUDE.md) bind
here too.

## The default transition class is a name until a row is written

`default_transition_class` calls `constantize` while the model's class body runs. The transition
model may not be loaded then, so `defaultTransitionClass` answers the name, and the
association resolves it when the first row is written. `auditTrail({ class })` takes the class.

## A save keeps its frame in the async context

`Save.around` spans an `await`, so two saves of one record can overlap. Every open save is on the
record's stack, which `Save.owed` reads. `Save.current` reads the frame of its own save from
`Fiber`. `Owner.saved` marks its entries written before it awaits the first row, and takes the
mark back from those that fail, so the other save does not write them again.

## One `Owner.Record` for every class

The gem prepends a `dup` of `Record` to each class, because of TruffleRuby's `super`. Here the
module itself is prepended. A record whose class and superclass both install it runs it once.

## The application imports the trailtie

`@blazetrails/trailties` is an optional peer, so the package root cannot import it. An app that
wants `trails g state-machines:audit-trail` imports
`@blazetrails/state-machines-audit-trail/audit-trail/trailtie`. `paper-trail` is the precedent.

## A journal belongs to its own attribute set

`Journal.attribute_set` unwraps `ActiveModel::ReindexedAttributeSet`, which Rails 8.1 does not
have. `Journal.attributeSet` returns its argument until trails ports the class.
