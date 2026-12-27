import { describe, expect, it } from "vitest";
import { Base, OutputBuffer } from "@blazetrails/actionview";
import { Capture, type CaptureContext } from "@blazetrails/ember-cli-trails/html-page/capture";

describe("HtmlPage::Capture with a view's output buffer", () => {
  it("captures markup an awaited block writes", async () => {
    const view = Base.empty() as unknown as CaptureContext & { outputBuffer: OutputBuffer };
    const outer = view.outputBuffer;
    const capture = new Capture(view, async (head, body) => {
      await head.append(async () => {
        await Promise.resolve();
        view.outputBuffer.safeAppend("<meta>");
      });
      await body.append(() => view.outputBuffer.safeAppend("<p>body</p>"));
    });

    expect(await capture.capture()).toEqual(["<meta>", "<p>body</p>"]);
    expect(view.outputBuffer).toBe(outer);
  });
});
