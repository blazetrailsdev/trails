import { Address, Message } from "@blazetrails/mail";
import { describe, expectTypeOf, it } from "vitest";

describe("Mail", () => {
  it("builds a message", () => {
    const mail = new Message({ from: "a@example.com", to: "b@example.com", subject: "Hi" });
    expectTypeOf(mail).toEqualTypeOf<Message>();
    expectTypeOf(mail.subject()).toEqualTypeOf<string | Uint8Array | null>();
    expectTypeOf(mail.from()).toEqualTypeOf<string | (string | null)[] | null>();
    expectTypeOf(mail.isMultipart()).toEqualTypeOf<boolean>();
    expectTypeOf(mail.toString()).toEqualTypeOf<string>();
  });
});

describe("Address", () => {
  it("reads its parts", () => {
    const address = new Address("Mikel <mikel@test.lindsaar.net>");
    expectTypeOf(address.address()).toEqualTypeOf<string | null>();
    expectTypeOf(address.domain()).toEqualTypeOf<string | null>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 2, expected 0..1)
    new Address("mikel@test.lindsaar.net", "Mikel");
  });
});
