import { describe, expect, it } from "vitest";
import { MessageVerifier } from "../lib/message-verifier.js";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

const Latin1Serializer = {
  dump: (value: unknown) => Buffer.from(value as string, "latin1"),
  load: (value: unknown) => Buffer.from(value as Uint8Array).toString("latin1"),
};

describe("MessageVerifier separator index", () => {
  it("verifies a message whose encoded body contains the separator", () => {
    const verifier = new MessageVerifier("Hey, I'm a secret!", {
      urlSafe: true,
      serializer: Latin1Serializer,
    });
    const data = "ûï¾ûï¾";
    const message = verifier.generate(data);
    expect(message.slice(0, message.lastIndexOf("--"))).toContain("--");
    expect(verifier.verify(message)).toBe(data);
  });

  it("rejects a message with no digest", () => {
    const verifier = new MessageVerifier("Hey, I'm a secret!");
    expect(verifier.validMessage("abc--")).toBe(false);
  });

  it("rejects a message that is not well-formed UTF-16", () => {
    const verifier = new MessageVerifier("Hey, I'm a secret!");
    const message = verifier.generate("data");
    expect(verifier.validMessage(`\uD800${message}`)).toBe(false);
  });
});

describe("MessageVerifier initialize_dup", () => {
  it("gives the dup its own rotations", () => {
    const verifier = new MessageVerifier("new secret");
    const dup = rbObjDup(verifier);
    dup.rotate("old secret");
    const message = new MessageVerifier("old secret").generate("data");
    expect(dup.verified(message)).toBe("data");
    expect(verifier.verified(message)).toBeNull();
  });
});

describe("MessageVerifier with a Symbol purpose", () => {
  it("matches the String of the same name, on either side", () => {
    const verifier = new MessageVerifier("secret");
    const bySymbol = verifier.generate("data", { purpose: ":login" });
    const byString = verifier.generate("data", { purpose: "login" });
    expect(bySymbol).toBe(byString);
    expect(verifier.verified(bySymbol, { purpose: "login" })).toBe("data");
    expect(verifier.verified(byString, { purpose: ":login" })).toBe("data");
    expect(verifier.verified(byString, { purpose: "logout" })).toBeNull();
  });
});
