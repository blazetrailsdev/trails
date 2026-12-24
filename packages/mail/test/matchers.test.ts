import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import "../lib/index.js";
import { Configuration } from "../lib/configuration.js";
import { Mail } from "../lib/mail.js";
import { Matchers } from "../lib/matchers/attachment-matchers.js";
import type { Message } from "../lib/message.js";
import { TestMailer } from "../lib/network/delivery-methods/test-mailer.js";

const { haveSentEmail, anyAttachment, anAttachmentWithFilename, anAttachmentWithMimeType } =
  Matchers;

describe("have_sent_email", () => {
  let testMail: Message;
  let oldDeliveryMethod: ReturnType<typeof Mail.deliveryMethod>;

  const buildTestMail = async (includeAttachments: boolean) => {
    const mail = Mail.new({
      from: "phil@example.com",
      to: ["bob@example.com", "fred@example.com"],
      cc: ["dad@example.com", "mom@example.com"],
      bcc: ["alice@example.com", "sue@example.com"],
      subject: "The facts you requested",
      body: "Here are the facts you requested. One-onethousand, two-onethousand.",
    });
    if (includeAttachments) {
      await mail
        .attachments()
        .set("myfile.pdf", { mimeType: "application/x-pdf", content: "test content" });
      await mail
        .attachments()
        .set("yourfile.csv", { mimeType: "application/csv", content: "1,2,3" });
    }
    return mail;
  };

  const testHtmlMail = () => {
    const mail = Mail.new({
      from: "phil@example.com",
      to: ["bob@example.com", "fred@example.com"],
      cc: ["dad@example.com", "mom@example.com"],
      bcc: ["alice@example.com", "sue@example.com"],
      subject: "The facts you requested",
    });
    mail.setTextPart("Here is the text-part");
    mail.setHtmlPart("Here is the html-part");
    return mail;
  };

  const firstAttachment = () => testMail.attachments()[0];
  const lastAttachment = () => testMail.attachments().at(-1)!;

  beforeAll(() => {
    oldDeliveryMethod = Mail.deliveryMethod();
    Mail.defaults(function () {
      this.deliveryMethod("test");
    });
  });

  beforeEach(async () => {
    TestMailer.deliveries = [];
    testMail = await buildTestMail(true);
    await testMail.deliver();
  });

  afterAll(() => {
    (Configuration.instance() as unknown as { _deliveryMethod: unknown })._deliveryMethod =
      oldDeliveryMethod;
  });

  describe("without any modifiers", () => {
    describe("when no e-mail has been sent", () => {
      beforeEach(() => {
        TestMailer.deliveries = [];
        expect(TestMailer.deliveries).toEqual([]);
      });

      it("is expected not to have_sent_email", () => {
        expect(haveSentEmail().isMatches(null)).toBe(false);
      });
    });

    describe("when e-mail has been sent", () => {
      beforeEach(() => {
        expect(TestMailer.deliveries.length).not.toBe(0);
      });

      it("is expected to have_sent_email", () => {
        expect(haveSentEmail().isMatches(null)).toBe(true);
      });
    });
  });

  describe("with #from", () => {
    describe("and a matching sender", () => {
      it("is expected to have_sent_email.from('phil@example.com')", () => {
        expect(haveSentEmail().from("phil@example.com").isMatches(null)).toBe(true);
      });
    });

    describe("and a non-matching sender", () => {
      it("is expected not to have_sent_email.from('sven@example.com')", () => {
        expect(haveSentEmail().from("sven@example.com").isMatches(null)).toBe(false);
      });
    });
  });

  describe("with #to", () => {
    describe("and a matching recipient", () => {
      it("is expected to have_sent_email.to('bob@example.com')", () => {
        expect(haveSentEmail().to("bob@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.to('fred@example.com')", () => {
        expect(haveSentEmail().to("fred@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.to('bob@example.com').to('fred@example.com')", () => {
        expect(haveSentEmail().to("bob@example.com").to("fred@example.com").isMatches(null)).toBe(
          true,
        );
      });
      it("is expected to have_sent_email.to(['bob@example.com', 'fred@example.com'])", () => {
        expect(haveSentEmail().to(["bob@example.com", "fred@example.com"]).isMatches(null)).toBe(
          true,
        );
      });
    });

    describe("and a non-matching recipient", () => {
      it("is expected not to have_sent_email.to('sven@example.com')", () => {
        expect(haveSentEmail().to("sven@example.com").isMatches(null)).toBe(false);
      });
    });
  });

  describe("with #cc", () => {
    describe("and a matching recipient", () => {
      it("is expected to have_sent_email.cc('mom@example.com')", () => {
        expect(haveSentEmail().cc("mom@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.cc('dad@example.com')", () => {
        expect(haveSentEmail().cc("dad@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.cc('mom@example.com').cc('dad@example.com')", () => {
        expect(haveSentEmail().cc("mom@example.com").cc("dad@example.com").isMatches(null)).toBe(
          true,
        );
      });
      it("is expected to have_sent_email.cc(['mom@example.com', 'dad@example.com'])", () => {
        expect(haveSentEmail().cc(["mom@example.com", "dad@example.com"]).isMatches(null)).toBe(
          true,
        );
      });
    });

    describe("and a non-matching recipient", () => {
      it("is expected not to have_sent_email.cc('granny@example.com')", () => {
        expect(haveSentEmail().cc("granny@example.com").isMatches(null)).toBe(false);
      });
    });
  });

  describe("with #bcc", () => {
    describe("and a matching recipient", () => {
      it("is expected to have_sent_email.bcc('alice@example.com')", () => {
        expect(haveSentEmail().bcc("alice@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.bcc('sue@example.com')", () => {
        expect(haveSentEmail().bcc("sue@example.com").isMatches(null)).toBe(true);
      });
      it("is expected to have_sent_email.bcc('alice@example.com').bcc('sue@example.com')", () => {
        expect(
          haveSentEmail().bcc("alice@example.com").bcc("sue@example.com").isMatches(null),
        ).toBe(true);
      });
      it("is expected to have_sent_email.bcc(['alice@example.com', 'sue@example.com'])", () => {
        expect(haveSentEmail().bcc(["alice@example.com", "sue@example.com"]).isMatches(null)).toBe(
          true,
        );
      });
    });

    describe("and a non-matching recipient", () => {
      it("is expected not to have_sent_email.bcc('mario@example.com')", () => {
        expect(haveSentEmail().bcc("mario@example.com").isMatches(null)).toBe(false);
      });
    });
  });

  describe("with #subject", () => {
    describe("and a matching subject", () => {
      it("is expected to have_sent_email.with_subject('The facts you requested')", () => {
        expect(haveSentEmail().withSubject("The facts you requested").isMatches(null)).toBe(true);
      });
    });

    describe("and a non-matching subject", () => {
      it("is expected not to have_sent_email.with_subject('facts you requested')", () => {
        expect(haveSentEmail().withSubject("facts you requested").isMatches(null)).toBe(false);
      });
      it("is expected not to have_sent_email.with_subject('the facts you')", () => {
        expect(haveSentEmail().withSubject("the facts you").isMatches(null)).toBe(false);
      });
      it("is expected not to have_sent_email.with_subject('outright lies')", () => {
        expect(haveSentEmail().withSubject("outright lies").isMatches(null)).toBe(false);
      });
    });
  });

  describe("with #subject_matching", () => {
    describe("and a matching subject", () => {
      it("is expected to have_sent_email.matching_subject(/(facts|fiction) you requested/)", () => {
        expect(
          haveSentEmail()
            .matchingSubject(/(facts|fiction) you requested/)
            .isMatches(null),
        ).toBe(true);
      });
    });

    describe("and a non-matching subject", () => {
      it("is expected not to have_sent_email.matching_subject(/The \\d+ facts you requested/)", () => {
        expect(
          haveSentEmail()
            .matchingSubject(/The \d+ facts you requested/)
            .isMatches(null),
        ).toBe(false);
      });
    });
  });

  describe("with #with_body", () => {
    describe("and a matching body", () => {
      it("is expected to have_sent_email.with_body('Here are the facts you requested. One-onethousand, two-onethousand.')", () => {
        expect(
          haveSentEmail()
            .withBody("Here are the facts you requested. One-onethousand, two-onethousand.")
            .isMatches(null),
        ).toBe(true);
      });
    });

    describe("and a non-matching body", () => {
      it("is expected not to have_sent_email.with_body('Here are the facts you requested.')", () => {
        expect(haveSentEmail().withBody("Here are the facts you requested.").isMatches(null)).toBe(
          false,
        );
      });
      it("is expected not to have_sent_email.with_body('are the facts you requested. One-onethousand')", () => {
        expect(
          haveSentEmail().withBody("are the facts you requested. One-onethousand").isMatches(null),
        ).toBe(false);
      });
      it("is expected not to have_sent_email.with_body('Be kind to your web-footed friends, for a duck may be somebody\\'s mother')", () => {
        expect(
          haveSentEmail()
            .withBody("Be kind to your web-footed friends, for a duck may be somebody's mother")
            .isMatches(null),
        ).toBe(false);
      });
    });
  });

  describe("with #with_attachments", () => {
    describe("and matching attachments", () => {
      describe("matching by filename", () => {
        it("is expected to have_sent_email.with_attachments(an_attachment_with_filename(first_attachment.filename))", () => {
          expect(
            haveSentEmail()
              .withAttachments(anAttachmentWithFilename(firstAttachment().filename()))
              .isMatches(null),
          ).toBe(true);
        });
      });

      describe("matching by mimetype", () => {
        it("is expected to have_sent_email.with_attachments(an_attachment_with_mime_type(first_attachment.mime_type))", () => {
          expect(
            haveSentEmail()
              .withAttachments(anAttachmentWithMimeType(firstAttachment().mimeType()))
              .isMatches(null),
          ).toBe(true);
        });
      });

      describe("single attachment passed", () => {
        it("is expected to have_sent_email.with_attachments(first_attachment)", () => {
          expect(haveSentEmail().withAttachments(firstAttachment()).isMatches(null)).toBe(true);
        });
      });

      describe("array of attachments passed", () => {
        it("is expected to have_sent_email.with_attachments([first_attachment, last_attachment])", () => {
          expect(
            haveSentEmail().withAttachments([firstAttachment(), lastAttachment()]).isMatches(null),
          ).toBe(true);
        });
      });

      describe("any_attachment passed", () => {
        it("is expected to have_sent_email.with_attachments([any_attachment])", () => {
          expect(haveSentEmail().withAttachments([anyAttachment()]).isMatches(null)).toBe(true);
        });
      });

      describe("chaining attachment matching", () => {
        it("is expected to have_sent_email.with_attachments(first_attachment).with_attachments([last_attachment])", () => {
          expect(
            haveSentEmail()
              .withAttachments(firstAttachment())
              .withAttachments([lastAttachment()])
              .isMatches(null),
          ).toBe(true);
        });
      });

      describe("ce matching", () => {
        it("is expected to have_sent_email.with_attachments(first_attachment).with_attachments([last_attachment])", () => {
          expect(
            haveSentEmail()
              .withAttachments(firstAttachment())
              .withAttachments([lastAttachment()])
              .isMatches(null),
          ).toBe(true);
        });
      });

      describe("attachment order is important", () => {
        it("is expected to have_sent_email.with_attachments([first_attachment, last_attachment])", () => {
          expect(
            haveSentEmail().withAttachments([firstAttachment(), lastAttachment()]).isMatches(null),
          ).toBe(true);
        });
        it("is expected not to have_sent_email.with_attachments([last_attachment, first_attachment])", () => {
          expect(
            haveSentEmail().withAttachments([lastAttachment(), firstAttachment()]).isMatches(null),
          ).toBe(false);
        });
      });
    });

    describe("and non-matching attachments", () => {
      it("is expected not to have_sent_email.with_attachments('no_match')", () => {
        expect(haveSentEmail().withAttachments("no_match").isMatches(null)).toBe(false);
      });
      it("is expected not to have_sent_email.with_attachments(an_attachment_with_filename('no_match'))", () => {
        expect(
          haveSentEmail().withAttachments(anAttachmentWithFilename("no_match")).isMatches(null),
        ).toBe(false);
      });
    });

    describe("and any attachments", () => {
      it("is expected to have_sent_email.with_any_attachments", () => {
        expect(haveSentEmail().withAnyAttachments().isMatches(null)).toBe(true);
      });
    });

    describe("and no attachments", () => {
      beforeEach(async () => {
        TestMailer.deliveries = [];
        testMail = await buildTestMail(false);
        await testMail.deliver();
      });
      it("is expected to have_sent_email.with_no_attachments", () => {
        expect(haveSentEmail().withNoAttachments().isMatches(null)).toBe(true);
      });
    });
  });

  describe("with #matching_body", () => {
    describe("and a matching body", () => {
      it("is expected to have_sent_email.matching_body(/one-?one(hundred|thousand)/i)", () => {
        expect(
          haveSentEmail()
            .matchingBody(/one-?one(hundred|thousand)/i)
            .isMatches(null),
        ).toBe(true);
      });
    });

    describe("and a non-matching body", () => {
      it("is expected not to have_sent_email.matching_body(/\\d+-onethousand/)", () => {
        expect(
          haveSentEmail()
            .matchingBody(/\d+-onethousand/)
            .isMatches(null),
        ).toBe(false);
      });
    });
  });

  describe("with a huge chain of modifiers", () => {
    it("is expected to have_sent_email.from('phil@example.com').to('bob@example.com').to('fred@example.com').with_subject('The facts you requested').with_attachments(test_mail.attachments.first).matching_subject(/facts (I|you)/).with_body('Here are the facts you requested. One-onethousand, two-onethousand.').matching_body(/(I|you) request/).with_any_attachments", () => {
      expect(
        haveSentEmail()
          .from("phil@example.com")
          .to("bob@example.com")
          .to("fred@example.com")
          .withSubject("The facts you requested")
          .withAttachments(firstAttachment())
          .matchingSubject(/facts (I|you)/)
          .withBody("Here are the facts you requested. One-onethousand, two-onethousand.")
          .matchingBody(/(I|you) request/)
          .withAnyAttachments()
          .isMatches(null),
      ).toBe(true);
    });
  });

  describe("with html-mail", () => {
    beforeEach(() => {
      TestMailer.deliveries = [];
    });

    describe("when html-mail has been sent", () => {
      beforeEach(async () => {
        await testHtmlMail().deliver();
      });

      describe("with #html_part", () => {
        describe("and a matching html_part.body", () => {
          it("is expected to have_sent_email.with_html('Here is the html-part')", () => {
            expect(haveSentEmail().withHtml("Here is the html-part").isMatches(null)).toBe(true);
          });
        });

        describe("and a non-matching html_part.body", () => {
          it("is expected not to have_sent_email.with_html('Here is the body')", () => {
            expect(haveSentEmail().withHtml("Here is the body").isMatches(null)).toBe(false);
          });
        });
      });

      describe("with #text_part", () => {
        describe("and a matching text_part.body", () => {
          it("is expected to have_sent_email.with_text('Here is the text-part')", () => {
            expect(haveSentEmail().withText("Here is the text-part").isMatches(null)).toBe(true);
          });
        });

        describe("and a non-matching text_part.body", () => {
          it("is expected not to have_sent_email.with_text('Here is the subject')", () => {
            expect(haveSentEmail().withText("Here is the subject").isMatches(null)).toBe(false);
          });
        });
      });
    });
  });
});
