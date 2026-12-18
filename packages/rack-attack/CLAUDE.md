# rack-attack — Claude guide

Rules that bind only inside `packages/rack-attack`. The repo-wide rules are in
the root [CLAUDE.md](../../CLAUDE.md).

## redis-store is not ported (`Redis::Store`)

`Rack::Attack::StoreProxy::RedisStoreProxy`
(`vendor/rack-attack/v6.8.0/lib/rack/attack/store_proxy/redis_store_proxy.rb`)
wraps a `Redis::Store`, the redis-store gem's client. That gem has no npm
counterpart and is not ported. The proxy class is ported and answers
`handle?` from a `Redis::Store` constant an application may seat on
`TopLevel`; the specs that build a `Redis::Store`
(`vendor/rack-attack/v6.8.0/spec/acceptance/stores/redis_store_spec.rb`, and
the `Redis::Store` arm of
`vendor/rack-attack/v6.8.0/spec/rack_attack_reset_spec.rb`) are parked as
`it.skip` / `describe.skip` under a `PERMANENT-SKIP:` line citing this
section. Ruled by the operator on 2026-12-08 (trails#11282).

## The store clients are loaded by an awaited step (`defined?(::Dalli)`, `defined?(::Redis)`, `defined?(::ConnectionPool)`)

The store proxies ask whether an optional gem is loaded
(`vendor/rack-attack/v6.8.0/lib/rack/attack/store_proxy/dalli_proxy.rb:10-15`,
`redis_proxy.rb:17`, `mem_cache_store_proxy.rb:10-12`). `@blazetrails/dalli`, `@blazetrails/redis` and
`@blazetrails/connection-pool` are optional peers, and ESM has no synchronous load, so this is
packages/activerecord/CLAUDE.md § "An adapter file is loaded by an awaited step":
`Rack::Attack.loadPath` holds one entry per gem (`dalli`, `redis`,
`connection_pool`), each of which imports the peer. The first two seat it on
their proxy; `ConnectionPool` seats itself on `TopLevel`, where `DalliProxy`
reads it.
The trailtie's `rack-attack.require_store_clients` initializer awaits each one
that is installed, before `config/initializers` run; code outside a booted
application awaits the entries it needs before it sets a store, as
`test/spec-helper.ts` does. An unseated peer reads as not defined, except in `DalliProxy.handle?`, which
awaits its own two entries when they are unseated: a Dalli client stored raw
answers `incr` itself, so an unwrapped one would never throttle.

Every `handle?` is then synchronous except `DalliProxy.handle?`, whose pooled
arm `store.with { |conn| conn.is_a?(::Dalli::Client) }` (`dalli_proxy.rb:15-16`)
is `@blazetrails/connection-pool`'s `with`, which checks a connection out asynchronously. So
`BaseProxy.lookup`, `Cache#store=` (`setStore`), `Cache.new` and
`Rack::Attack.cache` are async, and `Cache` is `protected constructor` +
`static async new` (docs/porting/promises.md § "Every promise has an owner"). Ruled by the operator
on 2026-12-08 (trails#11282).
