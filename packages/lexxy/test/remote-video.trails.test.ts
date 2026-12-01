import { describe, expect, it } from "vitest";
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

  it("answers nil for a non-video node", () => {
    expect(
      RemoteVideo.fromNode(node({ url: "https://example.com/a.png", "content-type": "image/png" })),
    ).toBeNull();
    expect(RemoteVideo.fromNode(node({ "content-type": "video/mp4" }))).toBeNull();
  });
});
