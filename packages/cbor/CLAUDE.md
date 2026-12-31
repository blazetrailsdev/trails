# cbor — Claude guide

Rules that bind only inside `packages/cbor`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md).

## `skip` reads a break as `read` does (`msgpack_unpacker_skip`)

`msgpack_unpacker_skip`
(`vendor/cbor/ccb09ff16ff1b3d294c2b30a28b486db911a7821/ext/cbor/unpacker.c:704-745`)
never clears the head byte of a break, and its own comment says
`XXX: check INDEF!`. So `9f 01 ff` counts down from 2^64 and hangs, `82 ff` is
accepted, and a long definite array that holds a break spins for its whole
declared length.

`Unpacker#unpackerSkip` does not copy that. It follows the container types of
`msgpack_unpacker_read` (`unpacker.c:614-690`): an indefinite-length container
ends at its break, and a break or a string chunk that `read` rejects is
`MalformedFormatError`. https://github.com/cabo/cbor-ruby/pull/40 proposes the
same for the gem: when it is released, bump and port it, but keep one case. It
completes a skipped indefinite-length string with nil, so the string around it
rejects `7f 7f 61 61 ff ff`. `read` accepts that, and so does `skip` here.

The input can come from a browser, and three bytes would hang the process.
Ruled by the operator on 2026-12-30 (trails#12099). This is not a language shortcoming, and it is no precedent for
another deviation.
