import "../../trails-helper.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { constantize } from "@blazetrails/activesupport";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import {
  Engine,
  Letter,
  LetterOpenerWeb,
  type LettersController as LettersControllerClass,
} from "@blazetrails/letter-opener/letter-opener-web";

const LettersController = constantize(
  "LetterOpenerWeb::LettersController",
) as typeof LettersControllerClass;

class LettersControllerTest extends TestCase {
  static {
    this.tests(LettersController);
  }
}

describe("LettersController", () => {
  let tc: LettersControllerTest;

  const letterPath = (options: { id: string; style: string }) =>
    LetterOpenerWeb.trailtieRoutesUrlHelpers!().letterPath(options);
  const lettersPath = () => LetterOpenerWeb.trailtieRoutesUrlHelpers!().lettersPath();

  beforeEach(async ({ task }) => {
    tc = new LettersControllerTest(task.name);
    (tc as { routes: unknown }).routes = Engine.instance().routes();
    await tc.beforeSetup();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    LetterOpenerWeb.resetBang();
  });

  describe("GET index", () => {
    beforeEach(async () => {
      vi.spyOn(Letter, "search").mockResolvedValue([]);
      await tc.get("index");
    });

    it("searches for all letters", () => {
      expect(Letter.search).toHaveBeenCalled();
    });

    it("returns an HTML 200 response", () => {
      expect(tc.response.status).toBe(200);
      expect(tc.response.contentType).toBe("text/html; charset=utf-8");
    });
  });

  describe("GET show", () => {
    const id = "an-id";
    const richText = 'rich text href="plain.html"';
    const plainText = 'plain text href="rich.html"';

    const foundLetterExamples = (letterStyle: string) => {
      beforeEach(async () => {
        const letter = {
          richText: async () => richText,
          plainText: async () => plainText,
          id,
          isValid: vi.fn(async () => true),
        };
        const find = vi.spyOn(Letter, "find").mockReturnValue(letter as unknown as Letter);
        await tc.get("show", { params: { id, style: letterStyle } });
        expect(find).toHaveBeenCalledExactlyOnceWith(id);
        expect(letter.isValid).toHaveBeenCalledOnce();
      });
    };

    describe("rich text version", () => {
      foundLetterExamples("rich");

      it("renders an HTML 200 response", () => {
        expect(tc.response.status).toBe(200);
        expect(tc.response.contentType).toBe("text/html; charset=utf-8");
      });

      it("renders the rich text contents", () => {
        expect(tc.response.body).toMatch(/^rich text/);
      });

      it("fixes plain text link", () => {
        expect(tc.response.body).not.toMatch(/href="plain.html"/);
        expect(tc.response.body).toMatch(
          new RegExp(`href="${regexpEscape(letterPath({ id, style: "plain" }))}"`),
        );
      });
    });

    describe("plain text version", () => {
      foundLetterExamples("plain");

      it("renders an HTML 200 response", () => {
        expect(tc.response.status).toBe(200);
        expect(tc.response.contentType).toBe("text/html; charset=utf-8");
      });

      it("renders the plain text contents", () => {
        expect(tc.response.body).toMatch(/^plain text/);
      });

      it("fixes rich text link", () => {
        expect(tc.response.body).not.toMatch(/href="rich.html"/);
        expect(tc.response.body).toMatch(
          new RegExp(`href="${regexpEscape(letterPath({ id, style: "rich" }))}"`),
        );
      });
    });

    describe("with wrong parameters", () => {
      it("should return 404 when invalid id given", async () => {
        await tc.get("show", { params: { id, style: "rich" } });
        expect(tc.response.status).toBe(404);
      });
    });
  });

  describe("GET attachment", () => {
    const id = "an-id";
    const attachmentPath = "path/to/attachment";
    let fileName: string;

    beforeEach(() => {
      fileName = "image.jpg";
      const letter = {
        attachments: async () => ({ [fileName]: attachmentPath }),
        id,
        isValid: async () => true,
      };
      vi.spyOn(Letter, "find").mockReturnValue(letter as unknown as Letter);
    });

    describe("when the file exists", () => {
      let sendFile: ReturnType<typeof vi.fn>;

      beforeEach(() => {
        const controller = tc.controller as LettersControllerClass;
        sendFile = vi.fn(() => controller.head(":ok"));
        Object.assign(controller, { sendFile });
      });

      it("sends the file as an inline attachment", async () => {
        await tc.get("attachment", { params: { id, file: fileName } });

        expect(tc.response.status).toBe(200);
        expect(sendFile).toHaveBeenCalledWith(attachmentPath, {
          filename: fileName,
          disposition: "inline",
        });
      });

      describe("when file name includes a dot", () => {
        beforeEach(() => {
          fileName = "image.dot.jpg";
        });

        it("sends the file as an inline attachment", async () => {
          await tc.get("attachment", { params: { id, file: fileName } });
          expect(sendFile).toHaveBeenCalledWith(attachmentPath, {
            filename: fileName,
            disposition: "inline",
          });
          expect(tc.response.status).toBe(200);
        });
      });
    });

    it("returns a 404 if attachment file can't be found", async () => {
      await tc.get("attachment", { params: { id, file: "unknown.woot" } });

      expect(tc.response.status).toBe(404);
    });
  });

  describe("DELETE clear", () => {
    it("removes all letters", async () => {
      const destroyAll = vi.spyOn(Letter, "destroyAll").mockResolvedValue();
      await tc.delete("clear");
      expect(destroyAll).toHaveBeenCalledOnce();
    });

    it("redirects back to index", async () => {
      await tc.delete("clear");
      tc.assertRedirectedTo(lettersPath());
    });
  });

  describe("DELETE destroy", () => {
    const id = "an-id";

    it("removes the selected letter", async () => {
      vi.spyOn(Letter.prototype, "isValid").mockResolvedValue(true);
      const destroy = vi.spyOn(Letter.prototype, "delete").mockResolvedValue();
      await tc.delete("destroy", { params: { id } });
      expect(destroy).toHaveBeenCalledOnce();
    });

    it("throws a 404 if attachment is outside of the letters base path", async () => {
      const badId = "../an-id";

      vi.spyOn(Letter.prototype, "isValid").mockResolvedValue(false);
      const destroy = vi.spyOn(Letter.prototype, "delete").mockResolvedValue();

      await tc.delete("destroy", { params: { id: badId } });

      expect(destroy).not.toHaveBeenCalled();
      expect(tc.response.status).toBe(404);
    });
  });
});
