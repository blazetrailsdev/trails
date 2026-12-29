# @blazetrails/redis-client

A small client for Redis 6 and later that speaks RESP3 and sends the commands you give it.
It is the port of the Ruby [redis-client](https://github.com/redis-rb/redis-client) gem
0.32.0. For a method per Redis command, use `@blazetrails/redis`, which is built on this
package.

## Usage

```ts
import { RedisClient } from "@blazetrails/redis-client";

const config = RedisClient.config({ url: "redis://10.0.1.1:6380/15" });
const redis = config.newPool({ timeout: 0.5, size: 5 });

await redis.call("PING"); // "PONG"
await redis.with(async (client) => {
  await client.call("SET", "mykey", "hello world");
  await client.call("GET", "mykey"); // "hello world"
});
```

**One client runs one command at a time.** `newClient()` and `new RedisClient()` give a
single connection with no lock, as in Ruby. Await each command before you send the next.
If requests share a connection, use `newPool()`, which checks one out for each call.

There is no `then` alias of `with`, because `await` would call it.

## Configuration

`RedisClient.config` takes the gem's options in camelCase: `url`, `host`, `port`, `path`,
`ssl`, `sslParams`, `db`, `id`, `username`, `password`, `timeout`, `connectTimeout`,
`readTimeout`, `writeTimeout`, `idleTimeout`, `reconnectAttempts`, `circuitBreaker`,
`protocol`, `middlewares` and `custom`. An unknown option raises `ArgumentError`. All
times are in seconds.

`RedisClient.sentinel({ name, sentinels, role })` finds the master or a replica through
Redis Sentinel. `await RedisClient.ring(...nodes)` spreads keys over several servers.

## Commands

Numbers become strings, arrays are flattened, and a plain object in last place is a set
of flags:

<!-- typecheck:setup
import type { RedisClient } from "@blazetrails/redis-client";
declare const redis: RedisClient;
-->

```ts
await redis.call("LPUSH", "list", [1, 2, 3], 4);
await redis.call("SET", "mykey", "value", { nx: true, ex: 60 });
```

To send a hash as field and value pairs in last place, use a `callV` array, whose last
object is not read as flags:

<!-- typecheck:setup
import type { RedisClient } from "@blazetrails/redis-client";
declare const redis: RedisClient;
-->

```ts
await redis.callV(["HSET", "hash", { foo: "1", bar: "2" }]);
```

A function in last place casts the reply. Replies are not converted otherwise. An integer
too large for a JavaScript number is a `bigint`.

<!-- typecheck:setup
import type { RedisClient } from "@blazetrails/redis-client";
declare const redis: RedisClient;
-->

```ts
await redis.call("EXISTS", "counter", (count) => Number(count) > 0); // true
```

`blockingCall(timeout, ...)` is for commands such as `BRPOP`. `callOnce(...)` is never
retried. `scan`, `sscan`, `hscan` and `zscan` take a function that gets each element.

## Pipelines and transactions

<!-- typecheck:setup
import type { RedisClient } from "@blazetrails/redis-client";
declare const redis: RedisClient;
-->

```ts
await redis.pipelined((pipeline) => {
  pipeline.call("SET", "foo", "bar");
  pipeline.call("INCR", "baz");
}); // ["OK", 1]

await redis.multi((transaction) => {
  transaction.call("INCR", "baz");
}); // [2]
```

`pipelined({ exception: false }, ...)` returns command errors in the array. `multi({ watch:
["key"] }, ...)` returns `null` if a watched key changed.

## Publish and subscribe

<!-- typecheck:setup
import { RedisClient } from "@blazetrails/redis-client";
-->

```ts
const pubsub = await new RedisClient().pubsub();
await pubsub.call("SUBSCRIBE", "channel-1");
const event = await pubsub.nextEvent(1); // ["subscribe", "channel-1", 1], or null after 1 second
```

## Differences from the gem

- The hiredis driver is not ported.
- Clients cannot be shared through a Ractor or a fork, which Node does not have.

## Tests

`pnpm -C packages/redis-client servers` starts the servers with Docker. Then:

```sh
REDIS_CLIENT_SERVERS=1 pnpm vitest run --no-file-parallelism packages/redis-client
```
