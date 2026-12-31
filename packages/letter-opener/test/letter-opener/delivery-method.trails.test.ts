import { afterEach, describe, expect, it, vi } from "vitest";
import { Time } from "@blazetrails/date";
import { Mail, type Message as MailMessage } from "@blazetrails/mail";
import { DeliveryMethod } from "@blazetrails/letter-opener";
import { Launchy } from "@blazetrails/letter-opener/launchy";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";

describe("DeliveryMethod", () => {
  const location = File.expandPath("../../tmp/delivery-method-trails", import.meta.dirname);

  afterEach(() => {
    vi.restoreAllMocks();
    FileUtils.rmRf(location);
  });

  it.each([
    [1798572862, /^1798572862_0_[0-9a-f]{7}$/],
    [1798572862.5, /^1798572862_5_[0-9a-f]{7}$/],
  ])("names the directory of a message sent at %d", async (now, directory) => {
    vi.spyOn(Launchy, "open").mockResolvedValue();
    vi.spyOn(Time, "now").mockReturnValue(Time.at(now));
    const mail = Mail.new(function (this: MailMessage) {
      this.from("foo@example.com");
      this.to("bar@example.com");
      this.body("Hello");
    });
    await new DeliveryMethod({ location }).deliverBang(mail);
    expect(Dir.children(location)).toEqual([expect.stringMatching(directory)]);
  });
});
