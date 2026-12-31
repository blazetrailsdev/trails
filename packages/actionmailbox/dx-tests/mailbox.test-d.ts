import { Base, type InboundEmail } from "@blazetrails/actionmailbox";
import { describe, expectTypeOf, it } from "vitest";

class ApplicationMailbox extends Base {
  static {
    this.routing({ ":ANY": "forwards" });
    this.routing(new Map([[/^save@/i, "forwards"]]));
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'each' for a String
    this.routing("forwards");
  }
}

class ForwardsMailbox extends ApplicationMailbox {
  static {
    this.beforeProcessing(":requireProjects");
    this.rescueFrom(RangeError, (error) => error.message);
  }

  override async process(): Promise<void> {
    const mail = await this.mail();
    expectTypeOf(this.inboundEmail).toEqualTypeOf<InboundEmail>();
    await this.bounceWith({ deliverLater: () => mail.subject, deliverNow: () => null });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'deliver_later' for a String
    await this.bounceWith("bounced");
  }
}

describe("a mailbox", () => {
  it("receives an inbound email", () => {
    expectTypeOf(ForwardsMailbox.receive).parameters.toEqualTypeOf<[InboundEmail]>();
  });
});
