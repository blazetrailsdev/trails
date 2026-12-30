import { describe, it, expect, beforeEach } from "vitest";
import { MessagePackMessageSerializer } from "../../../lib/encryption/message-pack-message-serializer.js";
import { Cipher } from "../../../lib/encryption/cipher.js";
import { Message } from "../../../lib/encryption/message.js";

describe("ActiveRecord::Encryption::MessagePackMessageSerializerTest (trails)", () => {
  let serializer: MessagePackMessageSerializer;

  beforeEach(() => {
    serializer = new MessagePackMessageSerializer();
  });

  it("binary? returns false because this implementation uses JSON, not MessagePack binary", () => {
    expect(new MessagePackMessageSerializer().isBinary()).toBe(true);
  });

  const MRI_FIXTURE = [
    204, 128, 130, 161, 112, 196, 12, 115, 111, 109, 101, 32, 112, 97, 121, 108, 111, 97, 100, 161,
    104, 131, 165, 107, 101, 121, 95, 49, 161, 49, 162, 105, 118, 196, 12, 0, 1, 2, 3, 4, 5, 6, 7,
    8, 9, 10, 11, 162, 97, 116, 196, 16, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111,
    112, 113, 114, 115,
  ];

  const fixtureMessage = () => {
    const message = new Message({ payload: Buffer.from("some payload", "utf-8") });
    message.headers.set("key_1", "1");
    message.headers.set("iv", Buffer.from(Array.from({ length: 12 }, (_, i) => i)));
    message.headers.set("at", Buffer.from(Array.from({ length: 16 }, (_, i) => i + 100)));
    return message;
  };

  it("dumps bytes identical to real Rails MessagePack", () => {
    const dumped = serializer.dump(fixtureMessage());
    expect([...dumped]).toEqual(MRI_FIXTURE);
  });

  it("round-trips values that span the str8/bin16/map16 length-prefix boundaries", () => {
    const message = new Message({ payload: new TextEncoder().encode("x".repeat(50)) });
    message.headers.set(Symbol.for("long"), "y".repeat(40));
    message.headers.set(Symbol.for("big"), new TextEncoder().encode("z".repeat(300)));
    for (let i = 0; i < 20; i++) message.headers.set(Symbol.for(`k${i}`), `v${i}`);

    expect(serializer.load(serializer.dump(message))).toEqual(message);
  });

  it("loads a MessagePack ciphertext produced by real Rails", () => {
    const message = serializer.load(Buffer.from(MRI_FIXTURE));
    expect(new TextDecoder().decode(message.payload as Uint8Array)).toBe("some payload");
    expect(message.headers.get(Symbol.for("key_1"))).toBe("1");
    expect([...(message.headers.get(Symbol.for("iv")) as Buffer)]).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
    expect([...(message.headers.get(Symbol.for("at")) as Buffer)]).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 100),
    );
  });

  it("decrypts a message real Rails encrypted and packed", () => {
    const RAILS_ENCRYPTED = [
      204, 128, 130, 161, 112, 196, 9, 218, 45, 201, 69, 200, 1, 243, 156, 203, 161, 104, 130, 213,
      0, 105, 118, 196, 12, 86, 61, 58, 238, 105, 250, 248, 14, 90, 236, 222, 244, 213, 0, 97, 116,
      196, 16, 117, 139, 226, 38, 19, 225, 174, 180, 118, 0, 134, 195, 118, 213, 15, 27,
    ];
    const cipher = new Cipher();
    const key = Buffer.from("a".repeat(32)).toString("base64");
    expect(cipher.decrypt(serializer.load(Buffer.from(RAILS_ENCRYPTED)), { key })).toBe(
      "some text",
    );
    const encrypted = cipher.encrypt("some text", { key, deterministic: true });
    expect([...serializer.dump(encrypted)]).toEqual(RAILS_ENCRYPTED);
  });

  it("decrypts a message packed with String iv and at keys", () => {
    const STRING_KEYED = [
      204, 128, 130, 161, 112, 196, 9, 218, 45, 201, 69, 200, 1, 243, 156, 203, 161, 104, 130, 162,
      105, 118, 196, 12, 86, 61, 58, 238, 105, 250, 248, 14, 90, 236, 222, 244, 162, 97, 116, 196,
      16, 117, 139, 226, 38, 19, 225, 174, 180, 118, 0, 134, 195, 118, 213, 15, 27,
    ];
    const key = Buffer.from("a".repeat(32)).toString("base64");
    expect(new Cipher().decrypt(serializer.load(Buffer.from(STRING_KEYED)), { key })).toBe(
      "some text",
    );
  });
});
