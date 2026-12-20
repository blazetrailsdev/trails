import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Notification } from "@blazetrails/redis/keyspace-notifications/notification.js";

describe("TestKeyspaceNotificationsNotification", () => {
  function build(overrides: Partial<ConstructorParameters<typeof Notification>[0]> = {}) {
    const defaults = {
      family: "keyspace",
      db: 0,
      event: "set",
      key: "mykey",
      channel: "__keyspace@0__:mykey",
      payload: "set",
    };
    return new Notification({ ...defaults, ...overrides });
  }

  it("readers", () => {
    const notification = build({ subkeys: ["a", "b"], pattern: "__keyspace@0__:*" });

    expect(notification.family).toBe("keyspace");
    expect(notification.db).toBe(0);
    expect(notification.event).toBe("set");
    expect(notification.key).toBe("mykey");
    expect(notification.subkeys).toEqual(["a", "b"]);
    expect(notification.channel).toBe("__keyspace@0__:mykey");
    expect(notification.payload).toBe("set");
    expect(notification.pattern).toBe("__keyspace@0__:*");
  });

  it("value equality", () => {
    expect(build()).toEqualRuby(build());
    expect(build()).not.toEqualRuby(build({ event: "del" }));
    expect(build().eql(build())).toBeTruthy();
    expect(build().hash()).toBe(build().hash());
  });

  it("to h", () => {
    const hash = build().toH();

    expect(hash.family).toBe("keyspace");
    expect(hash.key).toBe("mykey");
    expect(hash.subkeys).toEqual([]);
    expect(hash.pattern).toBeNull();
  });

  it("subkey convenience", () => {
    expect(build().subkey()).toBeNull();
    expect(build({ family: "subkeyspaceitem", subkeys: ["field1"] }).subkey()).toBe("field1");
  });

  it("subkey family predicate", () => {
    expect(build().isSubkeyFamily()).toBeFalsy();
    expect(build({ family: "keyevent" }).isSubkeyFamily()).toBeFalsy();
    expect(build({ family: "subkeyspace" }).isSubkeyFamily()).toBeTruthy();
    expect(build({ family: "subkeyspaceitem" }).isSubkeyFamily()).toBeTruthy();
  });

  it("subkeys frozen", () => {
    expect(Object.isFrozen(build({ subkeys: ["a"] }).subkeys)).toBeTruthy();
  });

  it("deeply frozen", () => {
    const notification = build({ subkeys: ["field"], pattern: "__keyspace@0__:*", db: "*" });

    expect(Object.isFrozen(notification)).toBeTruthy();
    for (const reader of ["db", "event", "key", "channel", "payload", "pattern"] as const) {
      expect(Object.isFrozen(notification[reader]), `${reader} should be frozen`).toBeTruthy();
    }
    for (const subkey of notification.subkeys) expect(Object.isFrozen(subkey)).toBeTruthy();
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)" — a JS string is always frozen, so the caller's key cannot be observed unfrozen.
  it.skip("freezing does not mutate caller arguments", () => {
    const key = "mutable-key";
    build({ key });

    expect(Object.isFrozen(key)).toBeFalsy();
  });
});
