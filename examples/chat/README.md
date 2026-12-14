# Chat

A group chat app: a trails port of 37signals' [once-campfire](https://github.com/basecamp/once-campfire).

## Load test

`test/performance/chatter.js` is a [k6](https://k6.io) script. It opens cable
connections at a constant rate for a minute, subscribes each one to the
channels a room page uses, and posts 100 messages halfway through.

It runs against the `performance` environment, which seeds 10,000 users, a
session for each and 201 rooms the first time the server starts. The signed
stream names in the script are for `SECRET_KEY_BASE=dummy`, so use that value
for every step:

```sh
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
