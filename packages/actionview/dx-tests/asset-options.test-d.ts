import type {
  AssetTagHelperHost,
  audioTag,
  autoDiscoveryLinkTag,
  faviconLinkTag,
  imageTag,
  javascriptIncludeTag,
  pictureTag,
  preloadLinkTag,
  stylesheetLinkTag,
  videoTag,
} from "@blazetrails/actionview";
import { describe, it } from "vitest";

declare const view: AssetTagHelperHost & {
  audioTag: typeof audioTag;
  autoDiscoveryLinkTag: typeof autoDiscoveryLinkTag;
  faviconLinkTag: typeof faviconLinkTag;
  imageTag: typeof imageTag;
  javascriptIncludeTag: typeof javascriptIncludeTag;
  pictureTag: typeof pictureTag;
  preloadLinkTag: typeof preloadLinkTag;
  stylesheetLinkTag: typeof stylesheetLinkTag;
  videoTag: typeof videoTag;
};
declare const untyped: Record<string, unknown>;
declare const sources: string[];

describe("the options of an asset tag helper", () => {
  it("takes the keys Rails reads and any HTML attribute", () => {
    view.imageTag("icon.png", { srcset: { "icon_2x.png": "2x" }, size: "16x10", "hx-get": "/" });
    view.imageTag("icon.png", { srcset: [["icon_2x.png", "2x"]], skipPipeline: true });
    view.faviconLinkTag("favicon.ico", { rel: "icon", skipPipeline: true, "hx-get": "/" });
    view.preloadLinkTag("a.woff2", { as: "font", crossorigin: true, "hx-get": "/" });
    view.autoDiscoveryLinkTag(":rss", "/feed", { title: "Feed" });
    view.autoDiscoveryLinkTag(":rss", { action: "feed", protocol: false });
  });

  it("takes sources alone, and sources followed by options", () => {
    view.javascriptIncludeTag("a", "b");
    view.javascriptIncludeTag(...sources);
    view.javascriptIncludeTag("a", "b", { nonce: true, skipPipeline: true, "hx-get": "/" });
    view.stylesheetLinkTag("a", "b", { media: "all", "hx-get": "/" });
    view.videoTag("a.ogg", "b.ogg", { poster: "a.png", controls: true, "hx-get": "/" });
    view.audioTag("a.wav", "b.wav", { autoplay: true, "hx-get": "/" });
    view.pictureTag("a.webp", "b.png", { image: { alt: "A" }, "hx-get": "/" });
    view.pictureTag("a.webp", { image: { alt: "A" } }, () => "<source>");
    view.pictureTag(() => "<source>");
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error skipPipeline is a flag
    view.imageTag("icon.png", { skipPipeline: "no" });
    // @ts-expect-error skipPipeline is a flag
    view.faviconLinkTag("favicon.ico", { skipPipeline: "no" });
    // @ts-expect-error skipPipeline is a flag
    view.preloadLinkTag("a.woff2", { skipPipeline: "no" });
  });

  it("closes the hash whose other keys auto_discovery_link_tag drops", () => {
    // @ts-expect-error auto_discovery_link_tag reads rel, type and title
    view.autoDiscoveryLinkTag(":rss", "/feed", { tilte: "Feed" });
  });

  it("accepts a variable whose keys are not known", () => {
    view.imageTag("icon.png", untyped);
    view.javascriptIncludeTag("a", untyped);
    view.stylesheetLinkTag("a", untyped);
    view.videoTag("a.ogg", untyped);
    view.audioTag("a.wav", untyped);
    view.pictureTag("a.webp", untyped);
    view.faviconLinkTag("favicon.ico", untyped);
    view.preloadLinkTag("a.woff2", untyped);
    view.autoDiscoveryLinkTag(":rss", "/feed", untyped);
  });
});
