# mini-magick — Claude guide

Rules that bind only inside `packages/mini-magick`. The repo-wide rules are in
the root [CLAUDE.md](../../CLAUDE.md).

## `Image#==` and `#hash` compare a warm signature (`Image::Info#signature`)

`Image#==` and `#hash` (`vendor/mini_magick/v5.3.1/lib/mini_magick/image.rb:156-163`)
read `signature`, which `Image::Info#signature` memoizes from an `identify`
run in line (`image/info.rb:112-114`). In trails that run is a child process,
so it is awaited: `Info#signature` answers the memoized String once it has
been read, and a Promise before that.

`==` and `hash` are synchronous, because `rbEqual` / `rbHash` dispatch to them
synchronously and an `await` there would make every `Hash` or `uniq` holding an
image async. **They compare the signature as it stands.** An image whose
signature has never been read compares and hashes its pending Promise: `==` is
false against every other image, and `hash` is identity. A caller that needs
content equality awaits `image.signature()` on both images first, which is
the warm cache `==` then reads.

Ruled by the operator on 2026-10-28. `Image#equals` and `#hash` carry no
receipt: their bodies make exactly Rails' calls with Rails' arms, so no gate
flags them and no receipt tag applies, and a prose citation is stripped by
`no-freeform-comments`. This section is the record, and `image.trails.test.ts`
pins both arms.

## The constructor's block is awaited by the next run (`Image#initialize`'s `combine_options`)

`Image#initialize` ends `combine_options(&block) if block`
(`vendor/mini_magick/v5.3.1/lib/mini_magick/image.rb:149-155`), a `mogrify`
run in line. In trails that run is an awaited child process and a JS
constructor cannot await, so the constructor seats its promise on
`Info#_pending`, and every later operation on the image awaits it first:
`Info#identify` and `#data`, and `Image#identify`, `#mogrify`, `#format`,
`#composite` (for its other image and mask too), `#write`, `#get_pixels` (after its map check), `#to_blob` and `#destroy!` (both async for this reason). A read made right after
`new Image(path, null, block)` therefore sees the block's changes, as Ruby's
does, and a failed block rejects that read rather than going unhandled.

Ruled by the operator on 2026-10-28 (converge, not `PERMANENT-SKIP`).

For the same reason `Tool.new` awaits its block before `call`
(`tool.rb:30-38`), and `Image#mogrify`, `#format` and `#composite` await the
user block inside theirs before the `-format` guard and the output path
(`image.rb:411-418,565-572`): Ruby's `yield` finishes first, so a read the
block makes (`subject.type`, `image_spec.rb:271-274`) sees the file as it
was, and options it adds land before the path.

## `method_missing` definers in this package

Class-specific rules under docs/porting/dispatch.md § "Ruby protocol methods with a different JS
mechanism"; its cross-table rules and
[docs/method-missing-definers.md](../../docs/method-missing-definers.md) apply too.

- `mini_magick/image.rb`'s `respond_to_missing?` answers `false`
  (`image.rb:471-473`) only to keep `Array#flatten` off an image, so its
  Proxy forwards every name but `PROTOCOL_PROBES` to `mogrify` without
  consulting it — the one exception to the first rule above (operator ruling,
  2026-10-22).
