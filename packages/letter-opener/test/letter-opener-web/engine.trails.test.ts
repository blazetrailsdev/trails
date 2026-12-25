import "./trails-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Base as ActionMailerBase } from "@blazetrails/actionmailer";
import { Mail, type Message } from "@blazetrails/mail";
import { MockRequest } from "@blazetrails/rack";
import { Task } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env as ENV, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { DeliveryMethod as LetterOpenerDeliveryMethod } from "@blazetrails/letter-opener";
import {
  DeliveryMethod,
  Letter,
  LetterOpenerWeb,
} from "@blazetrails/letter-opener/letter-opener-web";
import { Launchy } from "@blazetrails/letter-opener/launchy";
import { Trails } from "@blazetrails/trailties";

const location = Trails.root()!.join("tmp", "engine");

async function deliver(subject: string): Promise<void> {
  const mail = Mail.new();
  mail.deliveryMethod(DeliveryMethod, { location });
  mail.from("foo@example.com");
  mail.to("bar@example.com");
  mail.subject(subject);
  mail.textPart(function (this: Message) {
    this.body("Plain http://example.com");
  });
  mail.htmlPart(function (this: Message) {
    this.contentType("text/html; charset=UTF-8");
    this.body(`<body><a href="https://example.com/${subject}">link</a></body>`);
  });
  await mail.attachments().set("note.txt", "attached");
  await mail.deliver();
}

describe("Engine", () => {
  const request = new MockRequest(Trails.application!);
  const options = { HTTP_HOST: "localhost" };

  beforeEach(() => {
    LetterOpenerWeb.configure((config) => (config.lettersLocation = location));
    vi.spyOn(stdout, "write").mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    LetterOpenerWeb.resetBang();
    FileUtils.rmRf(location.toString());
  });

  it("registers both delivery methods with Action Mailer", () => {
    expect(ActionMailerBase.deliveryMethods.letterOpener).toBe(LetterOpenerDeliveryMethod);
    expect((ActionMailerBase as unknown as Record<string, unknown>).letterOpenerSettings).toEqual({
      messageTemplate: "light",
    });
    expect(ActionMailerBase.deliveryMethods.letterOpenerWeb).toBe(DeliveryMethod);
    expect(
      String(
        (ActionMailerBase as unknown as Record<string, { location: unknown }>)
          .letterOpenerWebSettings.location,
      ),
    ).toBe(Trails.root()!.join("tmp", "letter-opener").toString());
  });

  it("lists, shows and removes a delivered letter", async () => {
    await deliver("hello");
    const [letter] = await Letter.search();

    const index = await request.get("/letter_opener_web/", options);
    expect(index.status).toBe(200);
    expect(index.body).toContain(`src="/letter_opener_web/${letter.id}/rich"`);
    expect(index.body).toContain(`data-url="/letter_opener_web/${letter.id}/delete"`);
    expect(index.body).toContain("<dt>Subject:</dt>");
    expect(index.body).not.toContain("Attachments:");
    expect(index.body).toContain('class="list-group-item list-group-action d-flex');
    expect(index.body).toContain('p-2 message-headers active">');
    expect(index.body).toContain(`<a target="mail" href="/letter_opener_web/${letter.id}/rich">`);
    expect(index.body).toContain('<a class="btn btn-primary refresh" href="/letter_opener_web/">');
    const clear = /<a [^>]*btn-danger[^>]*>/.exec(index.body)![0];
    expect(clear).toContain('href="/letter_opener_web/clear"');
    expect(clear).toContain('data-method="post"');
    expect(clear).toContain('data-confirm="Are you sure?"');
    expect(index.body).toContain("favcount");
    expect(index.body).not.toContain("<%");

    const rich = await request.get(`/letter_opener_web/${letter.id}`, options);
    expect(rich.body).toContain(`href="/letter_opener_web/${letter.id}/plain"`);

    const plain = await request.get(`/letter_opener_web/${letter.id}/plain`, options);
    expect(plain.body).toContain(
      "Plain <a href='http://example.com' target='_blank'>http://example.com</a>",
    );

    const attachment = await request.get(
      `/letter_opener_web/${letter.id}/attachments/note.txt`,
      options,
    );
    expect(attachment.status).toBe(200);
    expect(attachment.body).toBe("attached");

    const destroyed = await request.post(`/letter_opener_web/${letter.id}/delete`, options);
    expect(destroyed.status).toBe(302);
    expect(await Letter.search()).toHaveLength(0);
  });

  it("renders an empty index", async () => {
    const response = await request.get("/letter_opener_web/", options);
    expect(response.status).toBe(200);
    expect(response.body).toContain('src="about:blank"');
  });

  it("does not leave the dry run set after overlapping deliveries", async () => {
    const original = ENV.LAUNCHY_DRY_RUN;
    await Promise.all(["one", "two", "three"].map(deliver));
    expect(ENV.LAUNCHY_DRY_RUN).toBe(original);
    expect(await Letter.search()).toHaveLength(3);
  });

  it("ignores a missing browser command", async () => {
    vi.spyOn(Launchy, "open").mockRejectedValue(new Launchy.CommandNotFoundError("none"));
    await deliver("hello");
    expect(await Letter.search()).toHaveLength(1);
  });

  it("tmp:letter-opener removes the letters", async () => {
    const cwd = Dir.pwd();
    Dir.chdir(Trails.root()!.toString());
    try {
      await FileUtils.mkdirPAsync("tmp/letter-opener/1234");
      await Trails.application!.loadTasks();
      await (await Task.get("tmp:letter-opener")).invoke();
      expect(File.isExist("tmp/letter-opener/1234")).toBe(false);
    } finally {
      Dir.chdir(cwd);
    }
  });
});
