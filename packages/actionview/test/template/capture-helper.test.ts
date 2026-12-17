import { describe, it, expect, beforeEach } from "vitest";

import type { SafeBuffer } from "@blazetrails/activesupport";
import { OutputBuffer } from "../../lib/buffers.js";
import { OutputFlow } from "../../lib/flows.js";
import {
  capture,
  contentFor,
  isContentFor,
  provide,
  withOutputBuffer,
  type CaptureHelperHost,
} from "../../lib/helpers/capture-helper.js";
import { contentTag } from "../../lib/helpers/tag-helper.js";
import { raw } from "../../lib/helpers/output-safety-helper.js";
import { assertNil } from "@blazetrails/activesupport/testing/assertions";

interface Host extends CaptureHelperHost {
  capture: typeof capture;
  contentFor: typeof contentFor;
  isContentFor: typeof isContentFor;
  provide: typeof provide;
  withOutputBuffer: typeof withOutputBuffer;
}

function makeHost(): Host {
  return {
    outputBuffer: new OutputBuffer(),
    viewFlow: new OutputFlow(),
    capture,
    contentFor,
    isContentFor,
    provide,
    withOutputBuffer,
  };
}

describe("CaptureHelperTest", () => {
  let av: Host;

  beforeEach(() => {
    av = makeHost();
  });

  it("capture captures the temporary output buffer in its block", async () => {
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
    const string = await av.capture(() => {
      av.outputBuffer!.concat("foo");
      av.outputBuffer!.concat("bar");
    });
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
    expect(string?.toString()).toBe("foobar");
  });

  it("capture captures the value returned by the block if the temporary buffer is blank", async () => {
    const string = await av.capture((a: string, b: string) => a + b, "foo", "bar");
    expect(string?.toString()).toBe("foobar");
  });

  it("capture with keyword arguments", async () => {
    const string = await av.capture((a: string, { b }: { b: string }) => a + b, "foo", {
      b: "bar",
    });
    expect(string?.toString()).toBe("foobar");
  });

  it("capture returns nil if the returned value is not a string", async () => {
    assertNil(await av.capture(() => 1));
  });

  it("capture escapes html", async () => {
    const string = await av.capture(() => "<em>bar</em>");
    expect(string?.toString()).toBe("&lt;em&gt;bar&lt;/em&gt;");
  });

  it("capture doesnt escape twice", async () => {
    const string = await av.capture(() => raw("&lt;em&gt;bar&lt;/em&gt;"));
    expect(string?.toString()).toBe("&lt;em&gt;bar&lt;/em&gt;");
  });

  it("capture does not reassign buffer", async () => {
    const original = av.outputBuffer;
    await av.capture(() => {
      expect(av.outputBuffer).toBe(original);
    });
  });

  it("content for used for read", async () => {
    await av.contentFor("foo", "foo");
    expect((await av.contentFor("foo"))?.toString()).toBe("foo");

    await av.contentFor("bar", undefined, undefined, () => "bar");
    expect((await av.contentFor("bar"))?.toString()).toBe("bar");
  });

  it("content for with multiple calls", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", "foo");
    await av.contentFor("title", "bar");
    expect((await av.contentFor("title"))?.toString()).toBe("foobar");
  });

  it("content for with multiple calls and flush", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", "foo");
    await av.contentFor("title", "bar", { flush: true });
    expect((await av.contentFor("title"))?.toString()).toBe("bar");
  });

  it("content for with block", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", undefined, undefined, () => {
      av.outputBuffer!.concat("foo");
      av.outputBuffer!.concat("bar");
      return null;
    });
    expect((await av.contentFor("title"))?.toString()).toBe("foobar");
  });

  it("content for with block and multiple calls with flush", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", undefined, undefined, () => "foo");
    await av.contentFor("title", undefined, { flush: true }, () => "bar");
    expect((await av.contentFor("title"))?.toString()).toBe("bar");
  });

  it("content for with block and multiple calls with flush nil content", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", undefined, undefined, () => "foo");
    await av.contentFor("title", null, { flush: true }, () => "bar");
    expect((await av.contentFor("title"))?.toString()).toBe("bar");
  });

  it("content for with block and multiple calls without flush", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", undefined, undefined, () => "foo");
    await av.contentFor("title", undefined, { flush: false }, () => "bar");
    expect((await av.contentFor("title"))?.toString()).toBe("foobar");
  });

  it("content for with whitespace block", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", "foo");
    await av.contentFor("title", undefined, undefined, () => {
      av.outputBuffer!.concat("  \n  ");
      return null;
    });
    await av.contentFor("title", "bar");
    expect((await av.contentFor("title"))?.toString()).toBe("foobar");
  });

  it("content for with whitespace block and flush", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", "foo");
    await av.contentFor("title", undefined, { flush: true }, () => {
      av.outputBuffer!.concat("  \n  ");
      return null;
    });
    await av.contentFor("title", "bar", { flush: true });
    expect((await av.contentFor("title"))?.toString()).toBe("bar");
  });

  it("content for returns nil when writing", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    assertNil(await av.contentFor("title", "foo"));
    assertNil(
      await av.contentFor("title", undefined, undefined, () => {
        av.outputBuffer!.concat("bar");
        return null;
      }),
    );
    assertNil(
      await av.contentFor("title", undefined, undefined, () => {
        av.outputBuffer!.concat("  \n  ");
        return null;
      }),
    );
    expect((await av.contentFor("title"))?.toString()).toBe("foobar");
    assertNil(await av.contentFor("title", "foo", { flush: true }));
    assertNil(
      await av.contentFor("title", undefined, { flush: true }, () => {
        av.outputBuffer!.concat("bar");
        return null;
      }),
    );
    assertNil(
      await av.contentFor("title", undefined, { flush: true }, () => {
        av.outputBuffer!.concat("  \n  ");
        return null;
      }),
    );
    expect((await av.contentFor("title"))?.toString()).toBe("bar");
  });

  it("content for returns nil when content missing", async () => {
    assertNil(await av.contentFor("some_missing_key"));
  });

  it("content for question mark", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", "title");
    expect(av.isContentFor("title")).toBeTruthy();
    expect(av.isContentFor("something_else")).toBeFalsy();
  });

  it("content for should be html safe after flush empty", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.contentFor("title", undefined, undefined, () => contentTag.call(av, "p", "title"));
    expect(((await av.contentFor("title")) as SafeBuffer).htmlSafe).toBeTruthy();
    await av.contentFor("title", "", { flush: true });
    await av.contentFor("title", undefined, undefined, () => contentTag.call(av, "p", "title"));
    expect(((await av.contentFor("title")) as SafeBuffer).htmlSafe).toBeTruthy();
  });

  it("provide", async () => {
    expect(av.isContentFor("title")).toBeFalsy();
    await av.provide("title", "hi");
    expect(av.isContentFor("title")).toBeTruthy();
    expect((await av.contentFor("title"))?.toString()).toBe("hi");
    await av.provide("title", "<p>title</p>");
    expect((await av.contentFor("title"))?.toString()).toBe("hi&lt;p&gt;title&lt;/p&gt;");

    av.viewFlow = new OutputFlow();
    await av.provide("title", "hi");
    await av.provide("title", raw("<p>title</p>"));
    expect((await av.contentFor("title"))?.toString()).toBe("hi<p>title</p>");
  });

  it("with output buffer swaps the output buffer given no argument", () => {
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
    const buffer = av.withOutputBuffer(null, () => {
      av.outputBuffer!.concat(".");
    });
    expect(buffer.toString().toString()).toBe(".");
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
  });

  it("with output buffer swaps the output buffer with an argument", () => {
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
    const buffer = new OutputBuffer(".");
    av.withOutputBuffer(buffer, () => {
      av.outputBuffer!.concat(".");
    });
    expect(buffer.toString().toString()).toBe("..");
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
  });

  it("with output buffer restores the output buffer", () => {
    const buffer = new OutputBuffer();
    av.outputBuffer = buffer;
    av.withOutputBuffer(null, () => {
      av.outputBuffer!.concat(".");
    });
    expect(buffer === av.outputBuffer).toBeTruthy();
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either" — an OutputBuffer holds a JS string, which has no encoding to force or read.
  it.skip("with output buffer sets proper encoding", () => {
    av.outputBuffer = new OutputBuffer();
    const buffer = av.outputBuffer as unknown as {
      encoding: string;
      forceEncoding(encoding: string): void;
    };

    const altEncoding = buffer.encoding === "US-ASCII" ? "UTF-8" : "US-ASCII";
    buffer.forceEncoding(altEncoding);

    av.withOutputBuffer(null, () => {
      expect((av.outputBuffer as unknown as { encoding: string }).encoding).toBe(altEncoding);
    });
  });

  it("with output buffer does not assume there is an output buffer", () => {
    expect(av.outputBuffer!.isEmpty()).toBeTruthy();
    expect(
      av
        .withOutputBuffer(null, () => {})
        .toString()
        .toString(),
    ).toBe("");
  });

  it("ignore the block return if its the buffer", async () => {
    av.outputBuffer!.safeConcat("something");
    const string = await av.capture(() => {
      av.outputBuffer!.concat("foo");
      av.outputBuffer!.concat("bar");
      return av.outputBuffer;
    });
    expect(string?.toString()).toBe("foobar");
  });
});
