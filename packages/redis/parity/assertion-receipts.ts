import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const redis: Record<string, AssertionReceipt[]> = {
  "redis:redis/encoding_test.rb › TestEncoding › returns properly encoded strings": [
    {
      kind: "refute_predicate",
      value: "s:\u00ff",
      as: null,
      reason:
        'encoding_test.rb:13 `refute_predicate "\\xFF", :valid_encoding?` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
    },
    {
      kind: "assert_predicate",
      value: null,
      as: null,
      reason:
        'encoding_test.rb:17 `assert_predicate bytes, :valid_encoding?` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
    },
  ],
  "redis:redis/keyspace_notifications/channels_test.rb › TestKeyspaceNotificationsChannels › builders return binary strings":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'channels_test.rb:52 `assert_equal Encoding::BINARY, channel.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
      },
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'channels_test.rb:54 `assert_equal Encoding::BINARY, CHANNELS.keyevent("expired").encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
      },
    ],
  "redis:redis/keyspace_notifications/channels_test.rb › TestKeyspaceNotificationsChannels › glob escape":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'channels_test.rb:73 `assert_equal Encoding::BINARY, CHANNELS.glob_escape("x").encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
      },
    ],
  "redis:redis/keyspace_notifications/parser_test.rb › TestKeyspaceNotificationsParser › does not mutate input strings":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'parser_test.rb:229 `assert_equal Encoding::UTF_8, channel.encoding` — a JS string carries no encoding tag (docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)")',
      },
    ],
};
