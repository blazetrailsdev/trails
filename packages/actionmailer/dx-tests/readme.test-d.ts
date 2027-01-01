import { Base, type MessageDelivery } from "@blazetrails/actionmailer";
import type { Message } from "@blazetrails/mail";
import { describe, expectTypeOf, it } from "vitest";

class NotifierMailer extends Base {
  static {
    this.default({ from: "no-reply@example.com" });
  }

  async welcome(recipient: string): Promise<Message> {
    this.attachments().set("terms.txt", "terms");
    return this.mail({ to: recipient, subject: "Welcome" });
  }
}

declare const delivery: MessageDelivery;

describe("Base", () => {
  it("answers a message from mail", () => {
    expectTypeOf(new NotifierMailer().welcome("a@example.com")).toEqualTypeOf<Promise<Message>>();
    expectTypeOf(Base.emailAddressWithName("a@example.com", "A")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of String into Hash
    NotifierMailer.default("from");
  });

  it("delivers a message", () => {
    expectTypeOf(delivery.message()).toEqualTypeOf<Promise<Message>>();
    delivery.deliverLater({ wait: 60 });
    delivery.deliverLaterBang({ queue: "low", priority: 5 });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'seconds' for a String
    delivery.deliverLater({ wait: "soon" });
  });
});
