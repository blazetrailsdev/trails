# Chat

A group chat app: a trails port of 37signals' [once-campfire](https://github.com/basecamp/once-campfire).

## Redis

Chat needs a Redis server: Action Cable broadcasts through it, and it holds the
cache. Both read `REDIS_URL`, which defaults to `redis://localhost:6379`. Jobs do
not use it: they run on Solid Queue, in its own SQLite database.

`bin/dev` starts `redis-server` (which must be installed) with `config/redis.conf`,
the web server and the job worker. If a Redis is already running on port 6379, stop
it first, even with `REDIS_URL` set: `redis-server` cannot start on a taken port, and
`bin/dev` stops everything when one process exits. The `test` environment needs no Redis, and
`development` uses it for the cache only after `bin/trails dev:cache` turns caching on.

`pnpm test:redis` checks the app on Redis. It starts `bin/trails server` and
`bin/jobs` as separate processes in the `performance` environment, on temporary
databases, and drives two browsers against them. It fails if it cannot reach the
Redis at `REDIS_URL`. It deletes cached message fragments there, so do not point it
at a Redis that another app uses.

## Seed data

`bin/trails db:seed` (also run by `bin/trails db:prepare` on a new database) loads
`db/seeds.ts`: a small team two weeks into using Chat, with about 500 messages
across open, closed and direct rooms, ending a few minutes before the seed runs.
It seeds nothing in the `production`, `performance` and `test` environments.
It is not idempotent: on a database that already has users it raises, so run
`bin/trails db:reset` to seed again.

Sign in as any of them with the password `secret123456`:

- `mara@example.com`, the administrator, with three unread rooms
- `theo`, `priya`, `jonas`, `lucia`, `sam`, `hana`, `diego`, `ines` or `kofi`,
  each `@example.com`

The conversations are in `db/seeds/conversations.txt`, one message a line under
a `# room day time` heading; avatars and attachments sit beside it.

## Load test

`test/performance/chatter.js` is a [k6](https://k6.io) script. It opens cable
connections at a constant rate for a minute, subscribes each one to the
channels a room page uses, and posts 100 messages halfway through.

It runs against the `performance` environment, which seeds 10,000 users, a
session for each and 201 rooms the first time the server starts. The signed
stream names in the script are for `SECRET_KEY_BASE=dummy`, so use that value
for every step. It needs Redis: start one first, or set `REDIS_URL`.

```sh
redis-server config/redis.conf &
export SECRET_KEY_BASE=dummy TRAILS_ENV=performance

bin/trails db:prepare
bin/trails vite:build
bin/trails runner test/performance/create-dummy-cookies.ts > test/performance/cookies.txt
bin/trails server -p 3000
```

`cookies.txt` holds one signed session cookie per seeded user. It is ignored by
git, and the script cannot run without it.

Then, from another shell in this directory:

```sh
docker run --rm --add-host=host.docker.internal:host-gateway \
  -e HOST=localhost -e PORT=3000 -e USERS=100 \
  -v "$PWD/test/performance:/src" grafana/k6 run /src/chatter.js
```

Each connection logs `Subscription confirmed` six times, and `Message received`
for every message posted while it is open.

## HTTP benchmark

`install.sh`, `build.sh` and `start.sh` follow `examples/conduit`'s. `build.sh`
builds the workspace, migrates the `performance` databases, runs
`test/performance/seed.ts` and writes `test/performance/cookies.txt`, then keeps
a copy of the seeded databases in `storage/bench-seed/`. Neither is committed.

```sh
./build.sh            # once
redis-server config/redis.conf &   # or set REDIS_URL for web and jobs
./start.sh reset      # before every run: a fresh copy of the seed
./start.sh web &      # the web process
./start.sh jobs &     # the Solid Queue worker, as a separate process
```

`install.sh` installs Redis. `scripts/bench/chat/run.sh` starts these itself, with a
new, empty Redis server on `config/redis.conf` beside them, and passes both its `REDIS_URL`.

`SECRET_KEY_BASE` is `dummy` throughout: it is a benchmark-only secret, and the
session cookies in `cookies.txt` (from `create-dummy-cookies.ts`) and the signed
stream names in `chatter.js` are signed with it.

### The seed

`seed.ts` writes fixed ids, fixed timestamps (from 2026-01-01 UTC, one message
a minute) and text from a fixed-seed generator, so two runs give the same rows.
It refuses to run on a seeded database.

- **10,000 users, one session each, 201 rooms**: the `performance` environment's
  shape, so the cable pass and `chatter.js` keep working.
- **Members per room**: room `n + 1` holds the users whose id divides `n`, as in
  `config/environments/performance.rb`. Room 1 (`n = 0`) holds all 10,000; the
  rest hold a handful, like small team rooms.
- **10,000 messages in room 1**: 250 pages of history, so paging back never runs
  out and search has a large index to match against.
- **100 messages in each other room**: two and a half pages, so `before` and
  `after` both return a full page.
- **A boost on every seventh message**: the room page renders boosts on a share
  of its messages, as a busy room does.
- **Bodies of 4 to 23 words from a 68-word vocabulary**: every word matches
  hundreds of messages, so a search fills its 100-result page.

### The mix

`test/performance/http.js` is a k6 script: it signs in by session cookie and mixes
the room page, paging before and after, posting a message with the page's CSRF
token, and search. The weights are `MIX` at its top. The script rolls against their sum, 80, and
posting first loads the room page for its CSRF token, so 80 iterations make 100
requests, and each figure below is a share of those 100:

- **Room page 15 (35 with posting's)**: opening a room is the request every visit starts with.
- **Paging before 25**: scrolling back through history, the commonest read after it.
- **Paging after 10**: catching up after reconnecting, rarer than scrolling back.
- **Posting 20**: chat is write-heavy; one post per four reads.
- **Search 10**: occasional, and the most expensive query in the app.

The script picks user `u` from 1 to 200 and room 1 or room `u + 1`, both of which
`u` belongs to; message ids follow from the seed's fixed layout. Every
response is checked for its status and for markup only the right page has, and a
failed check or request fails the run. `smoke.js` makes each request once; run it
before every measured run. Neither fetches anything from a CDN.

```sh
docker run --rm --network host -e BASE_URL=http://127.0.0.1:3000 \
  -v "$PWD/test/performance:/src" -w /src grafana/k6 run smoke.js
docker run --rm --network host -e BASE_URL=http://127.0.0.1:3000 -e VUS=32 -e DURATION=60s \
  -v "$PWD/test/performance:/src" -w /src grafana/k6 run http.js
```
