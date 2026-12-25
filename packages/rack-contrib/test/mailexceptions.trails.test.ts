import { Mail } from "@blazetrails/mail";
import { MockRequest, type RackApp } from "@blazetrails/rack";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { describe, expect, it } from "vitest";
import { MailExceptions } from "../lib/contrib/mailexceptions.js";

function mailExceptions(app: RackApp): MailExceptions {
  const middleware = new MailExceptions(app, (mail) => {
    mail.to("foo@example.org");
    mail.from("bar@example.org");
  });
  middleware.enableTestMode();
  return middleware;
}

describe("Rack::MailExceptions", () => {
  it("mails a native error and raises it again", async () => {
    const env = MockRequest.envFor("/");
    const app = mailExceptions(async () => {
      throw new TypeError("x is not a function");
    });
    await expect(app.call(env)).rejects.toThrow(TypeError);
    expect(env["mail.sent"]).toBe(true);
    expect(Mail.TestMailer.deliveries.at(-1)!.subject()).toBe("[exception] x is not a function");
  });

  it("leaves a throw to its catch", async () => {
    const env = MockRequest.envFor("/");
    const app = mailExceptions(async () => kernelThrow("done", "caught"));
    expect(await kernelCatch("done", () => app.call(env))).toBe("caught");
    expect(env["mail.sent"]).toBeUndefined();
  });
});
