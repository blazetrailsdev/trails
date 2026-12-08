# A per-flow connection lease (design)

Status: proposal, awaiting an operator ruling. Written for the tasks-repo story
`design-a-per-flow-connection-lease` (RFC 0123), which the owner opened on
2026-10-08 (blocked-story triage, decision 16).

The question: can trails lease an adapter to one logical flow, as Rails leases
it to one thread, so that the unpinned adapter lock can go back to `NullLock`
and the server-version barrier can take Rails' body?

The answer this design reaches is **no for both**, and it recommends not
building the lease. The reasoning is below so the ruling can be made on it.

## What Rails has

- A lease is per execution context:
  `@leases[ActiveSupport::IsolatedExecutionState.context]`
  (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract/connection_pool.rb:710-712`).
- A context is a thread or fiber, and it runs one statement at a time. So the
  adapter a context leases is never entered by two statements at once, and
  `lock_thread = nil` can install `NullLock`
  (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract_adapter.rb:157,181-191`).
- Only a pinned connection, which several threads share, gets a real monitor
  (`connection_pool.rb:335`).

## What trails has today

- `ConnectionPool#connectionLease` reads `this._leases.get(IsolatedExecutionState.context())`
  (`packages/activerecord/lib/connection-adapters/abstract/connection-pool.ts:678-680`),
  the same key as Rails.
- One trails `Thread` holds many in-flight promises. `Promise.all([Post.count(),
Post.first()])` reads one `Lease` twice, so both statements get one adapter.
  The pool carries `leaseHolds` (`connection-pool.ts:194`) to count the holders
  of a shared lease and release it after the last one.
- The adapter's `lock` is a real monitor by default (packages/activerecord/CLAUDE.md
  § "The adapter lock defaults to a monitor, not `NullLock`"). ruby-compat's
  `synchronize` runs each entry under an owner of its own, held in an async
  context variable (`packages/ruby-compat/lib/monitor.ts:46-51`), so a nested
  call re-enters and a sibling waits.
- `PoolConfig#serverVersion` takes the adapter lock where Rails takes the
  `PoolConfig` monitor (`packages/activerecord/lib/connection-adapters/pool-config.ts:40-47`),
  and `NullPool#serverVersion` takes its mutex behind an `isMonOwned` bypass
  (`connection-pool.ts:78-92`).

## What a flow can be keyed on

JS gives no identity to a promise or to "the code that is awaiting". The only
per-flow key available on every runtime trails supports is an async context
variable (`AsyncContextAdapter`, `packages/ruby-compat/lib/async-context-adapter.ts`):
a value set by `run(value, block)` and visible to everything `block` starts.
`IsolatedExecutionState.fork` and the monitor's owner are both built on it.

So a flow has to be **a scope somebody opens**. The candidate is the lease
boundary: `withConnection(block)` runs `block` inside
`flows.run(new Flow(), block)`, and `connectionLease()` reads the lease of the
innermost open flow, falling back to the context's lease for a sticky
`leaseConnection`.

Under that key:

- **Flows that enter the boundary separately are told apart.**
  `Promise.all([Post.count(), Post.first()])` outside a transaction opens two
  flows. Each checks out its own connection and the two statements run in
  parallel, as two Ruby threads would. `leaseHolds` is no longer reached on
  this path.
- **Siblings started inside one open flow are not told apart.** In
  `Post.transaction(async () => Promise.all([a(), b()]))`, in a block holding a
  sticky lease, and on every pinned test connection, `a` and `b` inherit the
  same flow value. Nothing fires when the second promise is created, so nothing
  can give it a key of its own. Both must use the transaction's connection, and
  they reach it concurrently.

The second case is the one Ruby cannot produce, and the lease cannot remove it.
Two things were considered to close it and rejected:

- **A promise hook** (`async_hooks`' `init`, V8's `PromiseHook`) does fire per
  promise. It is Node-only, so it is unavailable on the browser, Expo and Bun
  targets; it runs for every promise in the process; and package code may not
  import `node:*`.
- **A separate connection per sibling** breaks the transaction: `b` would run
  outside the transaction `a` is in.

## What it costs

One async-context scope per `withConnection`. Measured on Node 26.13 on
2026-12-01 with a plain-node loop of 2,000,000 awaited calls: 55-62 ns per bare
call against 480-510 ns per call wrapped in `AsyncLocalStorage#run`, so about
0.45 µs per statement. The monitor already pays the same price once per
`lock.synchronize` entry, so the lease would roughly double the async-context
cost of a statement.

It also changes pool pressure: a `Promise.all` over N model calls outside a
transaction asks for up to N connections where it asks for one today, and the
calls beyond the pool size wait in the queue.

## Can the adapter lock return to `NullLock`?

No. `NullLock` is safe only if no two statements can be inside one adapter at
once. With the lease, flows on different leases never share an adapter, but
siblings inside one flow still do, and the adapter cannot tell which kind of
caller it has. The multi-step sections the lock guards (`connect!`,
`reconnect!` inside `reset_transaction`, transaction materialization, a
statement followed by its `last_insert_rowid` read) each span an `await`, so
they interleave without it.

The monitor is the per-flow discriminator at the only granularity JS exposes:
it opens a scope at each statement and serializes the scopes. The section in
packages/activerecord/CLAUDE.md stays as ratified. Its decision-history line
"leasing per promise has no Ruby counterpart and no JS hook to key on" is
tightened to say what this design found: there is a key for separately entered
flows, and none for siblings under one lease.

## The server-version barrier

Rails' bodies are `@server_version || synchronize { @server_version ||=
connection.get_database_version }` (`pool_config.rb:39-40`,
`connection_pool.rb:30-31`). The deadlock measured on 2026-09-25 needs two
parties on one adapter: one holds the barrier and waits for the adapter lock
(the probe's `withRawConnection`), the other holds the adapter lock (inside
`connectBang` / `configureConnection`) and waits for the barrier.

With the lease, the two parties can no longer be different flows, because the
adapter belongs to one flow. They can still be siblings in that flow, for
example two statements started together on a connection that has not connected
yet. So the cycle survives, and the fix in `main` is the one that removes it:
take the adapter lock first, so both parties order the two locks the same way.

`server-version-barrier-takes-the-connection-lock-first` is therefore re-cut:
its converged shape (delete the outer lock) is unreachable for the same
language reason the monitor default is ratified for, and the story should
close `PERMANENT:` once the operator rules on this document. Until then it
stays blocked on that ruling, not on a lease.

## The synchronous lease

This design leaves `withConnectionSync` / `acquireConnectionSync` alone. A flow
key changes which `Lease` a caller reads; it does not change that `new`,
`where`, `arel`, the sanitizers and `toSql` cannot await a checkout. Those stay
CONVERGEABLE under the scope boundary of packages/activerecord/CLAUDE.md
§ "Schema reflection peeks at a warm cache" and their own stories.

## Recommendation

Do not build the per-flow lease for the purpose it was proposed for. It
delivers neither `NullLock` nor Rails' barrier body, and it adds a `Flow` scope
and a two-level lease lookup Rails does not have.

Its one real benefit is parallel statements for sibling calls outside a
transaction. That is a throughput feature with a pool-pressure cost, and if it
is wanted it should be filed and ruled on as that, separately.

Decisions asked of the operator:

1. Confirm the monitor default stays, with the per-flow lease recorded as
   tried and rejected.
2. Rule the outer adapter lock in `PoolConfig#serverVersion` and the
   `isMonOwned` bypass in `NullPool#serverVersion` permanent, so
   `server-version-barrier-takes-the-connection-lock-first` can close
   `PERMANENT:`.
