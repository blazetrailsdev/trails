import { describe, expect, it } from "vitest";
import { OutputBuffer } from "../../lib/buffers.js";
import { OutputFlow } from "../../lib/flows.js";
import { withOutputBuffer, type CaptureHelperHost } from "../../lib/helpers/capture-helper.js";

describe("CaptureHelper#withOutputBuffer (trails)", () => {
  const host = (): CaptureHelperHost => ({
    outputBuffer: new OutputBuffer(),
    viewFlow: new OutputFlow(),
  });

  it("keeps the swapped buffer until an async block settles", async () => {
    const view = host();
    const outer = view.outputBuffer;
    const captured = withOutputBuffer.call(view, null, async () => {
      view.outputBuffer!.concat("a");
      await Promise.resolve();
      view.outputBuffer!.concat("b");
    }) as unknown as Promise<OutputBuffer>;
    expect(view.outputBuffer).not.toBe(outer);
    expect((await captured).toString().toString()).toBe("ab");
    expect(view.outputBuffer).toBe(outer);
    expect(outer!.isEmpty()).toBe(true);
  });

  it("restores the output buffer when an async block rejects", async () => {
    const view = host();
    const outer = view.outputBuffer;
    await expect(
      withOutputBuffer.call(view, null, async () => {
        await Promise.resolve();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(view.outputBuffer).toBe(outer);
  });
});
