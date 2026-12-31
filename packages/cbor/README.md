# @blazetrails/cbor

A port of Ruby's [`cbor`](https://github.com/cabo/cbor-ruby) gem 0.6.2.2
(`vendor/cbor`): the Concise Binary Object Representation of RFC 8949. The
`webauthn` gem reads attestation objects and COSE keys with it. The package has
no npm dependency.

```ts
import { CBOR } from "@blazetrails/cbor";

const bytes = CBOR.encode([1, 2, 33.5, 4]); // Uint8Array 84 01 02 f9 50 30 04
CBOR.decode(bytes);
CBOR.decode(bytes, { symbolizeKeys: true });

const unpacker = new CBOR.Unpacker();
unpacker.feedEach(bytes, (obj) => {});
```

`decode` takes one whole object and raises `CBOR.MalformedFormatError` where
bytes follow it. `CBOR.Unpacker` reads one object after another and leaves the
rest in its buffer.

The gem is a C extension. Each file here is the file of the same name in the
gem's `doclib/`, which lists the methods in Ruby, and ports the C behind it:
`buffer.ts` is `ext/cbor/buffer.c` and `buffer_class.c`, `packer.ts` is
`packer.h`, `packer.c` and `packer_class.c`, `unpacker.ts` is `unpacker.c` and
`unpacker_class.c`, `core-ext.ts` is `core_ext.c`, and `cbor.ts` is `rbinit.c`.

## How values map

| CBOR                            | JS                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| integer, bignum (tags 2 and 3)  | a whole `number` where it is a safe integer, else a `bigint`                                                           |
| float                           | a `number`; a whole one decodes to a boxed `Number`, and `new Number(1)` encodes as the Float `1.0`                    |
| text string                     | `string`                                                                                                               |
| byte string                     | `Uint8Array`                                                                                                           |
| array                           | `Array`                                                                                                                |
| map                             | a plain object while every key is a string, else a ruby-compat `Hash`; a plain object, a `Map` and a `Hash` all encode |
| `null`, `undefined`             | `null` encodes and decodes; `undefined` encodes as null                                                                |
| tag 1                           | `Time` from `@blazetrails/date`                                                                                        |
| tags 32 (URI) and 35 (Regexp)   | `CBOR.Tagged`, unless `reconstructFromTags` lists the tag                                                              |
| any other tag, any other simple | `CBOR.Tagged`, `CBOR.Simple`                                                                                           |

A Ruby Symbol is a JS symbol: `Symbol.for("name")` encodes as text, and
`symbolizeKeys` answers keys as JS symbols.

`to_cbor` on a core class is looked up with `rbFSend`, since trails patches no
native prototype: `1.to_cbor` is `rbFSend(1, "toCbor")`. A class of your own
encodes by defining `toCbor(packer)`.

## Where the port differs from the gem

- **`Unpacker#skip` reads a break as `Unpacker#read` does.** The gem never clears
  a break it skips. Skipping an indefinite-length array or map (`9f 01 ff`)
  counts down from 2^64 and hangs, and a break inside a definite one is counted
  as every element left, so `82 ff` is accepted and a long one spins for its
  whole length. Here an indefinite-length container ends at its break, and a
  break or a chunk `read` rejects raises `MalformedFormatError`, as
  [cabo/cbor-ruby#40](https://github.com/cabo/cbor-ruby/pull/40) proposes for the
  gem.
- **A time past the year 275760**, or as far back, raises `RangeError` for tag 1,
  which is the limit of `Temporal`. A Ruby `Time` has none.
- **Invalid UTF-8 in a text string** decodes with U+FFFD in place of the bad
  bytes, because a JS string holds no invalid bytes. The gem keeps the bytes.
  With `symbolizeKeys`, such a key is the symbol of its bytes read as Latin-1.
- **A signaling NaN** (`f97c01`, `fa7f81ffff`) may come back quiet, as V8 may set
  the quiet bit of any NaN at any time. The gem keeps the payload.
- **Integer-like string keys** (`"1"`) of a plain object come first, in number
  order, which is how a JS object orders its keys. To encode them in another
  order, pass a `Map` or a `Hash`.
- **A whole `number` is an Integer**, `-0` included, so `1.0` encodes as `01`.
