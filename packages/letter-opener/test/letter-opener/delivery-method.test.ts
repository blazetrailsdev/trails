import type {} from "@blazetrails/vitest-matchers";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { Mail, type Message as MailMessage } from "@blazetrails/mail";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { DeliveryMethod, InvalidOption, LetterOpener } from "@blazetrails/letter-opener";
import { Launchy } from "@blazetrails/letter-opener/launchy";

const __FILE__ = import.meta.filename;
const TMP = File.expandPath("../../tmp/delivery-method", import.meta.dirname);

type Block = (this: MailMessage, mail: MailMessage) => unknown;

async function deliver(block: Block): Promise<MailMessage> {
  const mail = Mail.new();
  await block.call(mail, mail);
  return mail.deliver();
}

describe("DeliveryMethod", () => {
  const defaultLocation = File.join(TMP, "letter_opener");
  const spacedLocation = File.join(TMP, "letter_opener with space");
  let location: string;
  let open: MockInstance<(typeof Launchy)["open"]>;

  const plainFile = () => Dir.glob(`${location}/*/plain.html`)[0];
  const plain = () => CGI.unescapeHTML(File.read(plainFile()));

  const setup = (path: string) => {
    location = path;
    FileUtils.rmRf(location);
    Mail.defaults(function () {
      this.deliveryMethod(DeliveryMethod, { location, fileUriScheme: null });
    });
  };

  beforeEach(() => {
    open = vi.spyOn(Launchy, "open").mockResolvedValue();
    setup(defaultLocation);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    FileUtils.rmRf(TMP);
  });

  it("raises an exception if no location passed", () => {
    expect(() => new DeliveryMethod()).toThrow(InvalidOption);
    expect(() => new DeliveryMethod({ location: "foo" })).not.toThrow();
  });

  describe("integration", () => {
    const original = ENV.LAUNCHY_DRY_RUN ?? null;
    const originalBrowser = ENV.BROWSER ?? null;

    beforeEach(() => {
      open.mockRestore();
      open = vi.spyOn(Launchy, "open");
      setEnv("LAUNCHY_DRY_RUN", "true");
      setEnv("BROWSER", "/dev/null");
    });

    afterEach(() => {
      expect(open).toHaveBeenCalledOnce();
      setEnv("LAUNCHY_DRY_RUN", original);
      setEnv("BROWSER", originalBrowser);
    });

    describe("normal location path", () => {
      it("opens email", async () => {
        const puts = vi.spyOn(stdout, "write").mockReturnValue(true);
        await expect(
          deliver(function () {
            this.to("Bar bar@example.com");
            this.from("Foo foo@example.com");
            this.body("World! http://example.com");
          }),
        ).resolves.not.toThrow();
        expect(puts).toHaveBeenCalledOnce();
      });
    });

    describe("with spaces in location path", () => {
      beforeEach(() => setup(spacedLocation));

      it("opens email", async () => {
        const puts = vi.spyOn(stdout, "write").mockReturnValue(true);
        await expect(
          deliver(function () {
            this.to("Bar bar@example.com");
            this.from("Foo foo@example.com");
            this.body("World! http://example.com");
          }),
        ).resolves.not.toThrow();
        expect(puts).toHaveBeenCalledOnce();
      });
    });
  });

  describe("content", () => {
    describe("plain", () => {
      beforeEach(async () => {
        await deliver(function () {
          this.from("Foo <foo@example.com>");
          this.sender("Baz <baz@example.com>");
          this.replyTo("No Reply <no-reply@example.com>");
          this.to("Bar <bar@example.com>");
          this.cc("Qux <qux@example.com>");
          this.bcc("Qux <qux@example.com>");
          this.subject("Hello");
          this.body("World! http://example.com");
        });
        expect(open).toHaveBeenCalledOnce();
      });

      it("creates plain html document", () => {
        expect(File.isExist(plainFile())).toBeTruthy();
      });

      it("saves From field", () => {
        expect(plain()).toContain("Foo <foo@example.com>");
      });

      it("saves Sender field", () => {
        expect(plain()).toContain("Baz <baz@example.com>");
      });

      it("saves Reply-to field", () => {
        expect(plain()).toContain("No Reply <no-reply@example.com>");
      });

      it("saves To field", () => {
        expect(plain()).toContain("Bar <bar@example.com>");
      });

      it("saves Subject field", () => {
        expect(plain()).toContain("Hello");
      });

      it("saves Body with autolink", () => {
        expect(plain()).toContain('World! <a href="http://example.com">http://example.com</a>');
      });
    });

    describe("multipart", () => {
      const richFile = () => Dir.glob(`${location}/*/rich.html`)[0];
      const rich = () => CGI.unescapeHTML(File.read(richFile()));

      beforeEach(async () => {
        await deliver(function () {
          this.from("foo@example.com");
          this.to("bar@example.com");
          this.subject("Many parts with <html>");
          this.textPart(function (this: MailMessage) {
            this.body("This is <plain> text");
          });
          this.htmlPart(function (this: MailMessage) {
            this.contentType("text/html; charset=UTF-8");
            this.body("<h1>This is HTML</h1>");
          });
        });
        expect(open).toHaveBeenCalledOnce();
      });

      it("creates plain html document", () => {
        expect(File.isExist(plainFile())).toBeTruthy();
      });

      it("creates rich html document", () => {
        expect(File.isExist(richFile())).toBeTruthy();
      });

      it("shows link to rich html version", () => {
        expect(plain()).toContain("View HTML version");
      });

      it("saves text part", () => {
        expect(plain()).toContain("This is <plain> text");
      });

      it("saves html part", () => {
        expect(rich()).toContain("<h1>This is HTML</h1>");
      });

      it("saves escaped Subject field", () => {
        expect(plain()).toContain("Many parts with <html>");
      });

      it("shows subject as title", () => {
        expect(rich()).toContain("<title>Many parts with <html></title>");
      });
    });
  });

  describe("document with spaces in name", () => {
    beforeEach(async () => {
      setup(spacedLocation);
      await deliver(function () {
        this.from("Foo <foo@example.com>");
        this.to("bar@example.com");
        this.subject("Hello");
        this.body("World!");
      });
      expect(open).toHaveBeenCalledOnce();
    });

    it("creates plain html document", () => {
      File.isExist(plainFile());
    });

    it("saves From filed", () => {
      expect(plain()).toContain("Foo <foo@example.com>");
    });
  });

  describe("using deliver! method", () => {
    beforeEach(async () => {
      await Mail.new(function (this: MailMessage) {
        this.from("foo@example.com");
        this.to("bar@example.com");
        this.subject("Hello");
        this.body("World!");
      }).deliverBang();
      expect(open).toHaveBeenCalledOnce();
    });

    it("creates plain html document", () => {
      expect(File.isExist(plainFile())).toBeTruthy();
    });

    it("saves From field", () => {
      expect(plain()).toContain("foo@example.com");
    });

    it("saves To field", () => {
      expect(plain()).toContain("bar@example.com");
    });

    it("saves Subject field", () => {
      expect(plain()).toContain("Hello");
    });

    it("saves Body field", () => {
      expect(plain()).toContain("World!");
    });
  });

  describe("attachments in plain text mail", () => {
    beforeEach(async () => {
      await deliver(async function () {
        this.from("foo@example.com");
        this.to("bar@example.com");
        this.subject("With attachments");
        this.textPart(function (this: MailMessage) {
          this.body("This is <plain> text");
        });
        await this.attachments().set(File.basename(__FILE__), File.read(__FILE__));
      });
    });

    it("creates attachments dir with attachment", () => {
      const attachment = Dir.glob(`${location}/*/attachments/${File.basename(__FILE__)}`)[0];
      expect(File.isExist(attachment)).toBeTruthy();
    });

    it("saves attachment name", () => {
      const plain = File.read(Dir.glob(`${location}/*/plain.html`)[0]);
      expect(plain).toContain(File.basename(__FILE__));
    });
  });

  describe("attachments in rich mail", () => {
    let mail: MailMessage;
    const url = () => mail.attachments()[0].url();

    beforeEach(async () => {
      mail = await deliver(async function () {
        this.from("foo@example.com");
        this.to("bar@example.com");
        this.subject("With attachments");
        await this.attachments().set(File.basename(__FILE__), File.read(__FILE__));
        const url = this.attachments()[0].url();
        this.htmlPart(function (this: MailMessage) {
          this.contentType("text/html; charset=UTF-8");
          this.body(`Here's an image: <img src='${url}' />`);
        });
      });
    });

    it("creates attachments dir with attachment", () => {
      const attachment = Dir.glob(`${location}/*/attachments/${File.basename(__FILE__)}`)[0];
      expect(File.isExist(attachment)).toBeTruthy();
    });

    it("replaces inline attachment urls", () => {
      const text = File.read(Dir.glob(`${location}/*/rich.html`)[0]);
      expect(mail.parts[0].body()).toInclude(url());
      expect(text).not.toContain(url());
      expect(text).toContain(`attachments/${File.basename(__FILE__)}`);
    });
  });

  describe("attachments with non-word characters in the filename", () => {
    beforeEach(async () => {
      await deliver(async function () {
        this.from("foo@example.com");
        this.to("bar@example.com");
        this.subject("With attachments");
        this.textPart(function (this: MailMessage) {
          this.body("This is <plain> text");
        });
        await this.attachments().set("non word:chars/used,01-02.txt", File.read(__FILE__));

        const url = this.attachments()[0].url();
        this.htmlPart(function (this: MailMessage) {
          this.contentType("text/html; charset=UTF-8");
          this.body(`This is an image: <img src='${url}'>`);
        });
      });
    });

    it("creates attachments dir with attachment", () => {
      const attachment = Dir.glob(`${location}/*/attachments/non word-chars-used,01-02.txt`)[0];
      expect(File.isExist(attachment)).toBeTruthy();
    });

    it("saves attachment name", () => {
      const plain = File.read(Dir.glob(`${location}/*/plain.html`)[0]);
      expect(plain).toContain("non word-chars-used,01-02.txt");
    });

    it("replaces inline attachment names", () => {
      const text = File.read(Dir.glob(`${location}/*/rich.html`)[0]);
      expect(text).toContain("attachments/non word-chars-used,01-02.txt");
    });
  });

  describe("subjectless mail", () => {
    beforeEach(async () => {
      await deliver(function () {
        this.from("Foo foo@example.com");
        this.replyTo("No Reply no-reply@example.com");
        this.to("Bar bar@example.com");
        this.body("World! http://example.com");
      });
      expect(open).toHaveBeenCalledOnce();
    });

    it("creates plain html document", () => {
      expect(File.isExist(plainFile())).toBeTruthy();
    });
  });

  describe("delivery params", () => {
    it("raises an exception if there is no SMTP Envelope To value", async () => {
      await expect(
        deliver(function () {
          this.from("Foo foo@example.com");
          this.replyTo("No Reply no-reply@example.com");
          this.body("World! http://example.com");
        }),
      ).rejects.toThrow(ArgumentError);
      expect(open).not.toHaveBeenCalled();
    });

    it("does not raise an exception if there is at least one SMTP Envelope To value", async () => {
      await expect(
        deliver(function () {
          this.from("Foo foo@example.com");
          this.cc("Bar bar@example.com");
          this.replyTo("No Reply no-reply@example.com");
          this.body("World! http://example.com");
        }),
      ).resolves.not.toThrow();
      expect(open).toHaveBeenCalledOnce();
    });
  });

  describe("light template", () => {
    beforeEach(async () => {
      LetterOpener.configure((config) => {
        config.messageTemplate = "light";
      });

      Mail.defaults(function () {
        this.deliveryMethod(DeliveryMethod, { location });
      });

      await deliver(function () {
        this.subject("Foo subject");
        this.from("Foo foo@example.com");
        this.replyTo("No Reply no-reply@example.com");
        this.to("Bar bar@example.com");
        this.body("World! http://example.com");
      });
      expect(open).toHaveBeenCalledOnce();
    });

    afterEach(() => {
      LetterOpener.configure((config) => {
        config.messageTemplate = "default";
      });
    });

    it("creates plain html document", () => {
      expect(File.isExist(plainFile())).toBeTruthy();
    });
  });

  describe("specifying custom file_uri_scheme configuration option", () => {
    afterEach(async () => {
      Mail.defaults(function () {
        this.deliveryMethod(DeliveryMethod, { location });
      });

      await deliver(function () {
        this.subject("Foo subject");
        this.from("Foo foo@example.com");
        this.replyTo("No Reply no-reply@example.com");
        this.to("Bar bar@example.com");
        this.body("World! http://example.com");
      });
      expect(open).toHaveBeenCalledOnce();

      LetterOpener.configure((config) => {
        config.fileUriScheme = null;
      });
    });

    describe("file_uri_scheme is not set in configuration", () => {
      it("sends the path to Launchy with the 'file://' prefix by default", () => {
        open.mockImplementation(async (path) => {
          expect(path).not.toMatch(/^file:\/\//);
        });
      });
    });

    describe("file_uri_scheme is set in configuration", () => {
      it("sends the path to Launchy with the 'file://///wsl$/Ubuntu-18.04' prefix", () => {
        open.mockImplementation(async (path) => {
          expect(path).toMatch(/^file:\/\/\/\/\/wsl\$\/Ubuntu-18.04/);
        });

        LetterOpener.configure((config) => {
          config.fileUriScheme = "file://///wsl$/Ubuntu-18.04";
        });
      });
    });
  });
});
