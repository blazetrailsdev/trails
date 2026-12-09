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
