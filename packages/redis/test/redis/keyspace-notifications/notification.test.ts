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
    expect(build().equals(build())).toBe(true);
    expect(build().equals(build({ event: "del" }))).toBe(false);
    expect(build().eql(build())).toBe(true);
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
    expect(build().isSubkeyFamily()).toBe(false);
    expect(build({ family: "keyevent" }).isSubkeyFamily()).toBe(false);
    expect(build({ family: "subkeyspace" }).isSubkeyFamily()).toBe(true);
    expect(build({ family: "subkeyspaceitem" }).isSubkeyFamily()).toBe(true);
  });

  it("subkeys frozen", () => {
    expect(Object.isFrozen(build({ subkeys: ["a"] }).subkeys)).toBe(true);
  });

  it("deeply frozen", () => {
    const notification = build({ subkeys: ["field"], pattern: "__keyspace@0__:*", db: "*" });

    expect(Object.isFrozen(notification)).toBe(true);
    for (const reader of ["db", "event", "key", "channel", "payload", "pattern"] as const) {
      expect(Object.isFrozen(notification[reader]), `${reader} should be frozen`).toBe(true);
    }
    for (const subkey of notification.subkeys) expect(Object.isFrozen(subkey)).toBe(true);
  });

  it("freezing does not mutate caller arguments", () => {
    const subkeys = ["mutable-key"];
    build({ subkeys });

    expect(Object.isFrozen(subkeys)).toBe(false);
  });
});
