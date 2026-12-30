# msgpack parity

A differential fuzzer for the bytes `@blazetrails/msgpack` and
`ActiveSupport::MessagePack` write (RFC 0195). It builds the same value in Ruby
and in TypeScript, packs it with the msgpack gem and with trails, and compares:

- **dump**: the packed bytes are equal;
- **load**: trails unpacks the gem's bytes to the value the gem does;
- **reload**: that value re-packs to the bytes the gem re-packs it to;
- **error**: both sides raise the same class and message from the same step.

Not published (outside `lib/`), and not run in CI. CI replays `corpus/`, in
`test/parity-corpus.trails.test.ts`, without Ruby. The encryption cases need
activerecord, which depends on msgpack, so activerecord seats that surface
(`test/support/msgpack-parity.ts`) and replays them
(`test/cases/encryption/message-pack-corpus.trails.test.ts`).

```sh
pnpm typecheck                                     # the fuzzer reads each package's dist
pnpm fuzz:msgpack --seed 1 --iterations 100000
pnpm fuzz:msgpack --only 10                        # one ext id or native family
pnpm fuzz:msgpack --iterations 1000000 --shard 1/6 # one of 6 parallel processes
pnpm fuzz:msgpack --help
```

It needs `ruby` 3.3 (or `RUBY`) with the gems `vendor/` pins: msgpack 1.8.0, and
activesupport and activerecord 8.1.4.1. `oracle.rb` stops the run when a version
is another one, and loads the default gems of that Ruby, which trails mirrors,
over newer copies installed beside them.

A run takes each family's edge cases first and then random values, chosen near
the format's boundaries. Random Arrays, Hashes, Sets and
HashWithIndifferentAccesses hold every ext type but 127, whose objects raise on
most surfaces; family 127 puts them in containers itself. The `array` and `map`
families hold native types only, because they also run without the extensions.

Two families send bytes and not values:

- **corrupt** loads a payload with bytes changed, inserted, removed or cut off, on
  every surface but the encryption one;
- **stream** feeds a payload, whole or corrupted, to an `Unpacker` in chunks, and
  reads it with the calls in `STREAM_READS`.

A payload has no spec to look for a boundary in, so `boundaries.ts` scans its
bytes for the values it holds (`scan`), and a payload that holds one is not
compared further.

An iteration depends only on the seed and its number, so `--seed` and the printed
iteration repeat a finding. The run exits 1 on any unexplained divergence, and
prints it shrunk.

## A finding

1. File a story in the package RFC of the package that is wrong, with the byte
   diff. A limit of JS itself has no story, but a citation.
2. Add a boundary to `boundaries.ts`, with the receipt `CONVERGEABLE <story-id>`
   or `PERMANENT <citation>`. `trigger` names the smallest sub-value that causes
   it. The fuzzer replaces only those sub-values (with `replace`, or a
   leaf with nil) and compares again, so a boundary does not hide another
   divergence in the same value. A boundary on a container needs a `replace` that
   keeps what the container holds.
3. Add the value to its family's `edges` in `generate.ts`, and run with
   `--write-edges` to append it to the corpus.

`--write` appends shrunk findings directly. A finding is a red corpus case until
its fix lands. Neither option rewrites a case that is there.

## The corpus

One JSON array for each family, one case per line. `gem` is what the oracle
answered: `bytes` is base64, `built` and `loaded` describe the value, and text
longer than 1024 characters is its SHA-256. A case with a `boundary` must still
diverge. When it converges the test fails: delete the boundary and the `boundary`
fields.

## Value-specs

The two sides exchange a recipe for a value and not the value (`value-spec.ts`).

- Every scalar is a string. A JSON number loses `-0.0`, a Float that is whole,
  and an Integer past 2^53, which are the cases under test.
- A spec names the Ruby type. `{"t":"float","v":"1.0"}` is a Float, so `build.ts`
  makes a boxed `Number`.
- A map is a list of pairs, because a JS object moves integer-like keys.
- An encryption `message` is described by the names its accessors read
  (`headers.iv`), so a header trails cannot read is a divergence.
- A `packed` spec is bytes to load, not a value to build. A `stream` spec is the
  same for an `Unpacker`: the chunks it is fed, or an `io` that answers them, and
  the calls made on it. Its result is the list of what each call answered or
  raised.

## Measured limits

- **Nesting**: both sides load 128 levels, and raise `MessagePack::StackError`
  ("stack level too deep") from 129. Both pack at least 2000.
- **Compressed cache entries** are compared inflated: Ruby's zlib and Node's write
  different deflate streams for the same bytes.
- **Error names**: "undefined method" is compared with the method name in
  camelCase.
