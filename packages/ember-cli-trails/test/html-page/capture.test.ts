import { describe, expect, it } from "vitest";
import {
  Capture,
  type CaptureBlock,
  type CaptureContext,
} from "@blazetrails/ember-cli-trails/html-page/capture";

describe("HtmlPage::Capture", () => {
  describe("#capture", () => {
    describe("when the block accepts no arguments", () => {
      it("injects the block contents into the head", async () => {
        const capture = buildCapture(() => "head");

        const [head, body] = await capture.capture();

        expect(head).toBe("head");
        expect(body).toBe("");
      });
    });

    describe("when the block accepts 1 argument", () => {
      it("can append to the head", async () => {
        const capture = buildCapture((head) => head.append(() => "head"));

        const [head, body] = await capture.capture();

        expect(head).toBe("head");
        expect(body).toBe("");
      });
    });

    describe("when the block accepts 2 arguments", () => {
      it("can append to both the head and body", async () => {
        const capture = buildCapture(async (head, body) => {
          await head.append(() => "head");
          await body.append(() => "body");
        });

        const [head, body] = await capture.capture();

        expect(head).toBe("head");
        expect(body).toBe("body");
      });
    });
  });

  function buildCapture(block: CaptureBlock): Capture {
    return new Capture(new FakeContext(), block);
  }

  class FakeContext implements CaptureContext {
    withOutputBuffer(_buf: null, block: () => unknown): string {
      return block() as string;
    }
  }
});
