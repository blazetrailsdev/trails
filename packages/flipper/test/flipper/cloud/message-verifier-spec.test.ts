import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { beforeEach, describe, expect, it } from "vitest";
import { MessageVerifier } from "../../../lib/cloud/message-verifier.js";

const invalidSignature = (message: RegExp) =>
  expect.objectContaining({
    constructor: MessageVerifier.InvalidSignature,
    message: expect.stringMatching(message),
  });

describe("Flipper::Cloud::MessageVerifier", () => {
  const payload = "some payload";
  const secret = "secret";
  let timestamp: Time;

  beforeEach(() => {
    timestamp = Time.now();
  });

  it("rejects an empty secret", () => {
    expect(() => new MessageVerifier({ secret: "" })).toThrow(
      new ArgumentError("secret should not be empty"),
    );
  });

  describe("#generate", () => {
    it("generates signature that can be verified", () => {
      const messageVerifier = new MessageVerifier({ secret });
      const signature = messageVerifier.generate(payload, timestamp);
      const header = generateHeader({ timestamp, signature });
      expect(messageVerifier.verify(payload, header)).toBe(true);
    });
  });

  describe("#header", () => {
    it("generates a header in valid format", () => {
      const version = "v1";
      const messageVerifier = new MessageVerifier({ secret, version });
      const signature = messageVerifier.generate(payload, timestamp);
      const header = messageVerifier.header(signature, timestamp);
      expect(header).toEqual(`t=${timestamp.toI()},${version}=${signature}`);
    });
  });

  describe(".header", () => {
    it("generates a header in valid format", () => {
      const version = "v1";
      const messageVerifier = new MessageVerifier({ secret, version });
      const signature = messageVerifier.generate(payload, timestamp);

      const header = MessageVerifier.header(signature, timestamp, version);
      expect(header).toEqual(`t=${timestamp.toI()},${version}=${signature}`);
    });
  });

  describe("#verify", () => {
    it("raises a InvalidSignature when the header does not have the expected format", () => {
      const header = "i'm not even a real signature header";
      expect(() => {
        const messageVerifier = new MessageVerifier({ secret: "secret" });
        messageVerifier.verify(payload, header);
      }).toThrow(
        new MessageVerifier.InvalidSignature(
          "Unable to extract timestamp and signatures from header",
        ),
      );
    });

    it("raises a InvalidSignature when there are no signatures with the expected version", () => {
      const header = generateHeader({ version: "v0" });
      expect(() => {
        const messageVerifier = new MessageVerifier({ secret: "secret" });
        messageVerifier.verify(payload, header);
      }).toThrow(invalidSignature(/No signatures found with expected version/));
    });

    it("raises a InvalidSignature when there are no valid signatures for the payload", () => {
      const header = generateHeader({ signature: "bad_signature" });
      expect(() => {
        const messageVerifier = new MessageVerifier({ secret: "secret" });
        messageVerifier.verify(payload, header);
      }).toThrow(
        new MessageVerifier.InvalidSignature(
          "No signatures found matching the expected signature for payload",
        ),
      );
    });

    it("raises a InvalidSignature when the timestamp is not within the tolerance", () => {
      const header = generateHeader({ timestamp: Time.now().minus(15) as Time });
      expect(() => {
        const messageVerifier = new MessageVerifier({ secret });
        messageVerifier.verify(payload, header, { tolerance: 10 });
      }).toThrow(invalidSignature(/Timestamp outside the tolerance zone/));
    });

    it("returns true when the header contains a valid signature and the timestamp is within the tolerance", () => {
      const header = generateHeader();
      const messageVerifier = new MessageVerifier({ secret: "secret" });
      expect(messageVerifier.verify(payload, header, { tolerance: 10 })).toBe(true);
    });

    it("returns true when the header contains at least one valid signature", () => {
      const header = generateHeader() + ",v1=bad_signature";
      const messageVerifier = new MessageVerifier({ secret });
      expect(messageVerifier.verify(payload, header, { tolerance: 10 })).toBe(true);
    });

    it("returns true when the header contains a valid signature and the timestamp is off but no tolerance is provided", () => {
      const header = generateHeader({ timestamp: Time.at(12_345) });
      const messageVerifier = new MessageVerifier({ secret });
      expect(messageVerifier.verify(payload, header)).toBe(true);
    });
  });

  function generateHeader(
    options: { version?: string; timestamp?: Time; signature?: string } = {},
  ): string {
    options.version ??= "v1";

    const messageVerifier = new MessageVerifier({ secret, version: options.version });

    options.timestamp ??= timestamp;
    options.signature ??= messageVerifier.generate(payload, options.timestamp);

    return MessageVerifier.header(options.signature, options.timestamp, options.version);
  }
});
