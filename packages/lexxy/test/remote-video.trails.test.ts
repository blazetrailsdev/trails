import { describe, expect, it } from "vitest";
import { Base, LookupContext } from "@blazetrails/actionview";
import { File } from "@blazetrails/ruby-compat/file";
import { RemoteVideo } from "../lib/action-text/attachables/remote-video.js";

const node = (attrs: Record<string, string>) => ({ get: (name: string) => attrs[name] ?? null });

describe("ActionText::Attachables::RemoteVideo", () => {
  it("builds from a node with a url and a video content type", () => {
    const video = RemoteVideo.fromNode(
      node({
        url: "https://example.com/a.mp4",
        "content-type": "video/mp4",
        width: "640",
        height: "480",
        filename: "a.mp4",
      }),
    )!;
    expect(video.url).toBe("https://example.com/a.mp4");
    expect(video.contentType).toBe("video/mp4");
    expect(video.width).toBe("640");
    expect(video.toPartialPath()).toBe("action_text/attachables/remote_video");
    expect(video.attachablePlainTextRepresentation(null)).toBe("[a.mp4]");
  });

  it("renders its partial", async () => {
    const View = Base.withEmptyTemplateCache();
    const lookup = new LookupContext([File.expandPath("../app/views", import.meta.dirname)]);
    const video = new RemoteVideo({
      url: "https://example.com/a.mp4",
      contentType: "video/mp4",
      width: "640",
    });
    const html = String(
      await new View(lookup, {}, null).render({ partial: video.toPartialPath(), object: video }),
    );
    expect(html).toContain('width="640"');
    expect(html).toContain('src="https://example.com/a.mp4"');
  });

  it("answers nil for a non-video node", () => {
    expect(
      RemoteVideo.fromNode(node({ url: "https://example.com/a.png", "content-type": "image/png" })),
    ).toBeNull();
    expect(RemoteVideo.fromNode(node({ "content-type": "video/mp4" }))).toBeNull();
  });
});
