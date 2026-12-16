import { beforeEach, describe, it, expect } from "vitest";
import { assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { SafeBuffer, isHtmlSafe } from "@blazetrails/activesupport";
import {
  assertEqual,
  assertNil,
  assertNothingRaised,
  assertPredicate,
  assertRaise,
} from "@blazetrails/activesupport/testing/assertions";
import {
  assetPath,
  assetUrl,
  computeAssetHost,
  computeAssetPath,
  imagePath,
  imageUrl,
  javascriptPath,
  javascriptUrl,
  pathToImage,
  pathToJavascript,
  publicComputeAssetPath,
  pathToStylesheet,
  stylesheetPath,
  stylesheetUrl,
  urlToImage,
  urlToJavascript,
  videoPath,
  pathToVideo,
  videoUrl,
  urlToVideo,
  audioPath,
  pathToAudio,
  audioUrl,
  urlToAudio,
  fontPath,
  fontUrl,
  urlToFont,
  urlToStylesheet,
  type AssetPathOptions,
  type AssetUrlHelperHost,
} from "../../lib/helpers/asset-url-helper.js";
import { Mime } from "@blazetrails/actionpack";
import { HTML5 } from "@blazetrails/nokogiri";
import { Template } from "../../lib/template.js";
import {
  applyStylesheetMediaDefault,
  autoDiscoveryLinkTag,
  faviconLinkTag,
  imageDecoding,
  imageLoading,
  audioTag,
  imageTag,
  javascriptIncludeTag,
  preloadLinkTag,
  preloadLinksHeader,
  pictureTag,
  setImageDecoding,
  setApplyStylesheetMediaDefault,
  setImageLoading,
  setPreloadLinksHeader,
  autoIncludeNonceForScripts,
  autoIncludeNonceForStyles,
  setAutoIncludeNonceForScripts,
  setAutoIncludeNonceForStyles,
  stylesheetLinkTag,
  videoTag,
  type AssetTagHelperHost,
} from "../../lib/helpers/asset-tag-helper.js";
import type { CaptureHelperHost } from "../../lib/helpers/capture-helper.js";
import { contentTag, tag } from "../../lib/helpers/tag-helper.js";
import { assertDomEqual } from "../../lib/rails-dom-testing/assertions/dom-assertions.js";

Template.mimeTypesImplementation = Mime;

const withPreloadLinksHeader = (fn: () => void, newPreloadLinksHeader: boolean = true): void => {
  const originalPreloadLinksHeader = preloadLinksHeader;
  setPreloadLinksHeader(newPreloadLinksHeader);
  try {
    fn();
  } finally {
    setPreloadLinksHeader(originalPreloadLinksHeader);
  }
};

const withAutoIncludeNonceForScripts = (
  fn: () => void,
  newAutoIncludeNonceForScripts: boolean = true,
): void => {
  const originalAutoIncludeNonceForScripts = autoIncludeNonceForScripts;
  setAutoIncludeNonceForScripts(newAutoIncludeNonceForScripts);
  try {
    fn();
  } finally {
    setAutoIncludeNonceForScripts(originalAutoIncludeNonceForScripts);
  }
};

const withAutoIncludeNonceForStyles = (
  fn: () => void,
  newAutoIncludeNonceForStyles: boolean = true,
): void => {
  const originalAutoIncludeNonceForStyles = autoIncludeNonceForStyles;
  setAutoIncludeNonceForStyles(newAutoIncludeNonceForStyles);
  try {
    fn();
  } finally {
    setAutoIncludeNonceForStyles(originalAutoIncludeNonceForStyles);
  }
};

const request = {
  baseUrl: "http://www.example.com",
  protocol: "http://",
  contentSecurityPolicyNonceDirectives: null as string[] | null,
  sendEarlyHints() {},
};
const response = { headers: new Map<string, string>(), isSending: false };
const host = {
  contentTag,
  computeAssetPath,
  publicComputeAssetPath,
  request,
  urlFor: (..._args: unknown[]) => "http://www.example.com",
  response,
  contentSecurityPolicyNonce: () => "iyhD0Yc0W+c=",
} as unknown as AssetTagHelperHost & CaptureHelperHost;

type PathHelper = (this: AssetUrlHelperHost, source: string, options?: AssetPathOptions) => string;
const table = (helper: PathHelper, rows: [string, string, AssetPathOptions?][]) =>
  rows.map(([source, tag, options]): [() => string, string] => [
    () => helper.call(host, source, options),
    tag,
  ]);
const ex = "http://www.example.com";

const AssetPathToTag = table(assetPath, [
  ["", ""],
  ["   ", ""],
  ["foo", "/foo"],
  ["style.css", "/style.css"],
  ["xmlhr.js", "/xmlhr.js"],
  ["xml.png", "/xml.png"],
  ["dir/xml.png", "/dir/xml.png"],
  ["/dir/xml.png", "/dir/xml.png"],
  ["script.min", "/script.min"],
  ["script.min.js", "/script.min.js"],
  ["style.min", "/style.min"],
  ["style.min.css", "/style.min.css"],
  ["http://www.outside.com/image.jpg", "http://www.outside.com/image.jpg"],
  ["HTTP://www.outside.com/image.jpg", "HTTP://www.outside.com/image.jpg"],
  ["style", "/stylesheets/style.css", { type: "stylesheet" }],
  ["xmlhr", "/javascripts/xmlhr.js", { type: "javascript" }],
  ["xml.png", "/images/xml.png", { type: "image" }],
]);

const JavascriptPathToTag = table(javascriptPath, [
  ["xmlhr", "/javascripts/xmlhr.js"],
  ["super/xmlhr", "/javascripts/super/xmlhr.js"],
  ["/super/xmlhr.js", "/super/xmlhr.js"],
  ["xmlhr.min", "/javascripts/xmlhr.min.js"],
  ["xmlhr.min.js", "/javascripts/xmlhr.min.js"],
  ["xmlhr.js?123", "/javascripts/xmlhr.js?123"],
  ["xmlhr.js?body=1", "/javascripts/xmlhr.js?body=1"],
  ["xmlhr.js#hash", "/javascripts/xmlhr.js#hash"],
  ["xmlhr.js?123#hash", "/javascripts/xmlhr.js?123#hash"],
]);

const javascripts: [string, string][] = [
  ["xmlhr", "/javascripts/xmlhr.js"],
  ["super/xmlhr", "/javascripts/super/xmlhr.js"],
  ["/super/xmlhr.js", "/super/xmlhr.js"],
];
const PathToJavascriptToTag = table(pathToJavascript, javascripts);
const JavascriptUrlToTag = table(
  javascriptUrl,
  javascripts.map(([s, t]) => [s, ex + t]),
);
const UrlToJavascriptToTag = table(
  urlToJavascript,
  javascripts.map(([s, t]) => [s, ex + t]),
);

const StyleUrlToTag = table(stylesheetUrl, [
  ["bank", `${ex}/stylesheets/bank.css`],
  ["bank.css", `${ex}/stylesheets/bank.css`],
  ["subdir/subdir", `${ex}/stylesheets/subdir/subdir.css`],
  ["/subdir/subdir.css", `${ex}/subdir/subdir.css`],
]);

const UrlToStyleToTag = table(urlToStylesheet, [
  ["style", `${ex}/stylesheets/style.css`],
  ["style.css", `${ex}/stylesheets/style.css`],
  ["dir/file", `${ex}/stylesheets/dir/file.css`],
  ["/dir/file.rcss", `${ex}/dir/file.rcss`, { extname: false }],
  ["/dir/file", `${ex}/dir/file.rcss`, { extname: ".rcss" }],
]);

const media = (dir: string, ext: string): [string, string][] => [
  ["xml", `/${dir}/xml`],
  [`xml.${ext}`, `/${dir}/xml.${ext}`],
  [`dir/xml.${ext}`, `/${dir}/dir/xml.${ext}`],
  [`/dir/xml.${ext}`, `/dir/xml.${ext}`],
];
const urls = (rows: [string, string][]): [string, string][] => rows.map(([s, t]) => [s, ex + t]);

const ImagePathToTag = table(imagePath, media("images", "png"));
const PathToImageToTag = table(pathToImage, media("images", "png"));
const ImageUrlToTag = table(imageUrl, urls(media("images", "png")));
const UrlToImageToTag = table(urlToImage, urls(media("images", "png")));

const StylePathToTag: [() => string, string][] = [
  [() => stylesheetPath.call(host, "bank"), "/stylesheets/bank.css"],
  [() => stylesheetPath.call(host, "bank.css"), "/stylesheets/bank.css"],
  [() => stylesheetPath.call(host, "subdir/subdir"), "/stylesheets/subdir/subdir.css"],
  [() => stylesheetPath.call(host, "/subdir/subdir.css"), "/subdir/subdir.css"],
  [() => stylesheetPath.call(host, "style.min"), "/stylesheets/style.min.css"],
  [() => stylesheetPath.call(host, "style.min.css"), "/stylesheets/style.min.css"],
];

const PathToStyleToTag: [() => string, string][] = [
  [() => pathToStylesheet.call(host, "style"), "/stylesheets/style.css"],
  [() => pathToStylesheet.call(host, "style.css"), "/stylesheets/style.css"],
  [() => pathToStylesheet.call(host, "dir/file"), "/stylesheets/dir/file.css"],
  [() => pathToStylesheet.call(host, "/dir/file.rcss", { extname: false }), "/dir/file.rcss"],
  [() => pathToStylesheet.call(host, "/dir/file", { extname: ".rcss" }), "/dir/file.rcss"],
];

const autoDiscovery = (...args: unknown[]): unknown =>
  (autoDiscoveryLinkTag as (...a: unknown[]) => unknown).call(host, ...args);
const AutoDiscoveryToTag: [() => unknown, string][] = [
  [
    () => autoDiscovery(),
    '<link href="http://www.example.com" rel="alternate" title="RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":rss"),
    '<link href="http://www.example.com" rel="alternate" title="RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":atom"),
    '<link href="http://www.example.com" rel="alternate" title="ATOM" type="application/atom+xml" />',
  ],
  [
    () => autoDiscovery(":json"),
    '<link href="http://www.example.com" rel="alternate" title="JSON" type="application/json" />',
  ],
  [
    () => autoDiscovery(":rss", { action: "feed" }),
    '<link href="http://www.example.com" rel="alternate" title="RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":rss", "http://localhost/feed"),
    '<link href="http://localhost/feed" rel="alternate" title="RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":rss", "//localhost/feed"),
    '<link href="//localhost/feed" rel="alternate" title="RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":rss", { action: "feed" }, { title: "My RSS" }),
    '<link href="http://www.example.com" rel="alternate" title="My RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(":rss", {}, { title: "My RSS" }),
    '<link href="http://www.example.com" rel="alternate" title="My RSS" type="application/rss+xml" />',
  ],
  [
    () => autoDiscovery(null, {}, { type: "text/html" }),
    '<link href="http://www.example.com" rel="alternate" title="" type="text/html" />',
  ],
  [
    () => autoDiscovery(null, {}, { title: "No stream.. really", type: "text/html" }),
    '<link href="http://www.example.com" rel="alternate" title="No stream.. really" type="text/html" />',
  ],
  [
    () => autoDiscovery(":rss", {}, { title: "My RSS", type: "text/html" }),
    '<link href="http://www.example.com" rel="alternate" title="My RSS" type="text/html" />',
  ],
  [
    () => autoDiscovery(":atom", {}, { rel: "Not so alternate" }),
    '<link href="http://www.example.com" rel="Not so alternate" title="ATOM" type="application/atom+xml" />',
  ],
];

const favicon = (...args: unknown[]): unknown =>
  (faviconLinkTag as (...a: unknown[]) => unknown).call(host, ...args);

const FaviconLinkToTag: [() => unknown, string][] = [
  [() => favicon(), '<link href="/images/favicon.ico" rel="icon" type="image/x-icon" />'],
  [
    () => favicon("favicon.ico"),
    '<link href="/images/favicon.ico" rel="icon" type="image/x-icon" />',
  ],
  [
    () => favicon("favicon.ico", { rel: "foo" }),
    '<link href="/images/favicon.ico" rel="foo" type="image/x-icon" />',
  ],
  [
    () => favicon("favicon.ico", { rel: "foo", type: "bar" }),
    '<link href="/images/favicon.ico" rel="foo" type="bar" />',
  ],
  [
    () => favicon("mb-icon.png", { rel: "apple-touch-icon", type: "image/png" }),
    '<link href="/images/mb-icon.png" rel="apple-touch-icon" type="image/png" />',
  ],
];

const link = (...args: unknown[]): unknown => stylesheetLinkTag.call(host, ...args);

const StyleLinkToTag: [() => unknown, string][] = [
  [() => link("bank"), '<link href="/stylesheets/bank.css" rel="stylesheet" />'],
  [() => link("bank.css"), '<link href="/stylesheets/bank.css" rel="stylesheet" />'],
  [() => link("/elsewhere/file"), '<link href="/elsewhere/file.css" rel="stylesheet" />'],
  [() => link("subdir/subdir"), '<link href="/stylesheets/subdir/subdir.css" rel="stylesheet" />'],
  [
    () => link("bank", { media: "all" }),
    '<link href="/stylesheets/bank.css" media="all" rel="stylesheet" />',
  ],
  [
    () => link("bank", { host: "assets.example.com" }),
    '<link href="http://assets.example.com/stylesheets/bank.css" rel="stylesheet" />',
  ],
  [
    () => link("http://www.example.com/styles/style"),
    '<link href="http://www.example.com/styles/style" rel="stylesheet" />',
  ],
  [
    () => link("http://www.example.com/styles/style.css"),
    '<link href="http://www.example.com/styles/style.css" rel="stylesheet" />',
  ],
  [
    () => link("//www.example.com/styles/style.css"),
    '<link href="//www.example.com/styles/style.css" rel="stylesheet" />',
  ],
];

const img = (...args: [unknown, Record<string, unknown>?]): unknown => imageTag.call(host, ...args);
const gif = "data:image/gif;base64,R0lGODlhAQABAID/AMDAwAAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";

const ImageLinkToTag: [() => unknown, string][] = [
  [() => img("xml.png"), `<img src="/images/xml.png" />`],
  [
    () => img("rss.gif", { alt: "RSS syndication" }),
    `<img alt="RSS syndication" src="/images/rss.gif" />`,
  ],
  [() => img("gold.png", { size: "20" }), `<img height="20" src="/images/gold.png" width="20" />`],
  [() => img("gold.png", { size: 20 }), `<img height="20" src="/images/gold.png" width="20" />`],
  [
    () => img("silver.png", { size: "90.9" }),
    `<img height="90.9" src="/images/silver.png" width="90.9" />`,
  ],
  [
    () => img("silver.png", { size: 90.9 }),
    `<img height="90.9" src="/images/silver.png" width="90.9" />`,
  ],
  [
    () => img("gold.png", { size: "45x70" }),
    `<img height="70" src="/images/gold.png" width="45" />`,
  ],
  [
    () => img("gold.png", { size: "45x70" }),
    `<img height="70" src="/images/gold.png" width="45" />`,
  ],
  [
    () => img("silver.png", { size: "67.12x74.09" }),
    `<img height="74.09" src="/images/silver.png" width="67.12" />`,
  ],
  [
    () => img("silver.png", { size: "67.12x74.09" }),
    `<img height="74.09" src="/images/silver.png" width="67.12" />`,
  ],
  [
    () => img("bronze.png", { size: "10x15.7" }),
    `<img height="15.7" src="/images/bronze.png" width="10" />`,
  ],
  [
    () => img("bronze.png", { size: "10x15.7" }),
    `<img height="15.7" src="/images/bronze.png" width="10" />`,
  ],
  [
    () => img("platinum.png", { size: "4.9x20" }),
    `<img height="20" src="/images/platinum.png" width="4.9" />`,
  ],
  [
    () => img("platinum.png", { size: "4.9x20" }),
    `<img height="20" src="/images/platinum.png" width="4.9" />`,
  ],
  [() => img("error.png", { size: "45 x 70" }), `<img src="/images/error.png" />`],
  [() => img("error.png", { size: "1,024x768" }), `<img src="/images/error.png" />`],
  [() => img("error.png", { size: "768x1,024" }), `<img src="/images/error.png" />`],
  [() => img("error.png", { size: "x" }), `<img src="/images/error.png" />`],
  [() => img("google.com.png"), `<img src="/images/google.com.png" />`],
  [() => img("slash..png"), `<img src="/images/slash..png" />`],
  [() => img(".pdf.png"), `<img src="/images/.pdf.png" />`],
  [
    () => img("http://www.rubyonrails.com/images/rails.png"),
    `<img src="http://www.rubyonrails.com/images/rails.png" />`,
  ],
  [
    () => img("//www.rubyonrails.com/images/rails.png"),
    `<img src="//www.rubyonrails.com/images/rails.png" />`,
  ],
  [() => img("mouse.png", { alt: null }), `<img src="/images/mouse.png" />`],
  [() => img(gif, { alt: null }), `<img src="${gif}" />`],
  [() => img(""), `<img src="" />`],
  [
    () => img("gold.png", { data: { title: "Trails Application" } }),
    `<img data-title="Trails Application" src="/images/gold.png" />`,
  ],
  [
    () => img("rss.gif", { srcset: "/assets/pic_640.jpg 640w, /assets/pic_1024.jpg 1024w" }),
    `<img srcset="/assets/pic_640.jpg 640w, /assets/pic_1024.jpg 1024w" src="/images/rss.gif" />`,
  ],
  [
    () => img("rss.gif", { srcset: { "pic_640.jpg": "640w", "pic_1024.jpg": "1024w" } }),
    `<img srcset="/images/pic_640.jpg 640w, /images/pic_1024.jpg 1024w" src="/images/rss.gif" />`,
  ],
  [
    () =>
      img("rss.gif", {
        srcset: [
          ["pic_640.jpg", "640w"],
          ["pic_1024.jpg", "1024w"],
        ],
      }),
    `<img srcset="/images/pic_640.jpg 640w, /images/pic_1024.jpg 1024w" src="/images/rss.gif" />`,
  ],
];

const PicturePathToTag = table(imagePath, media("images", "webp"));
const PathToPictureToTag = table(pathToImage, media("images", "webp"));
const PictureUrlToTag = table(imageUrl, urls(media("images", "webp")));
const UrlToPictureToTag = table(urlToImage, urls(media("images", "webp")));

const VideoPathToTag = table(videoPath, media("videos", "ogg"));
const PathToVideoToTag = table(pathToVideo, media("videos", "ogg"));
const VideoUrlToTag = table(videoUrl, urls(media("videos", "ogg")));
const UrlToVideoToTag = table(urlToVideo, urls(media("videos", "ogg")));

const video = (...args: unknown[]): unknown => videoTag.call(host, ...args);

const VideoLinkToTag: [() => unknown, string][] = [
  [() => video("xml.ogg"), `<video src="/videos/xml.ogg"></video>`],
  [
    () => video("rss.m4v", { autoplay: true, controls: true }),
    `<video autoplay="autoplay" controls="controls" src="/videos/rss.m4v"></video>`,
  ],
  [
    () => video("rss.m4v", { preload: "none" }),
    `<video preload="none" src="/videos/rss.m4v"></video>`,
  ],
  [
    () => video("gold.m4v", { size: "160x120" }),
    `<video height="120" src="/videos/gold.m4v" width="160"></video>`,
  ],
  [
    () => video("gold.m4v", { size: "320x240" }),
    `<video height="240" src="/videos/gold.m4v" width="320"></video>`,
  ],
  [
    () => video("silver.m4v", { size: "100.3x200.6" }),
    `<video height="200.6" src="/videos/silver.m4v" width="100.3"></video>`,
  ],
  [
    () => video("silver.m4v", { size: "100.3x200.6" }),
    `<video height="200.6" src="/videos/silver.m4v" width="100.3"></video>`,
  ],
  [
    () => video("bronze.m4v", { size: "50x12.7" }),
    `<video height="12.7" src="/videos/bronze.m4v" width="50"></video>`,
  ],
  [
    () => video("bronze.m4v", { size: "50x12.7" }),
    `<video height="12.7" src="/videos/bronze.m4v" width="50"></video>`,
  ],
  [
    () => video("platinum.m4v", { size: "10.1x24" }),
    `<video height="24" src="/videos/platinum.m4v" width="10.1"></video>`,
  ],
  [
    () => video("platinum.m4v", { size: "10.1x24" }),
    `<video height="24" src="/videos/platinum.m4v" width="10.1"></video>`,
  ],
  [
    () => video("trailer.ogg", { poster: "screenshot.png" }),
    `<video poster="/images/screenshot.png" src="/videos/trailer.ogg"></video>`,
  ],
  [
    () => video("error.avi", { size: "100" }),
    `<video height="100" src="/videos/error.avi" width="100"></video>`,
  ],
  [
    () => video("error.avi", { size: 100 }),
    `<video height="100" src="/videos/error.avi" width="100"></video>`,
  ],
  [() => video("error.avi", { size: "100 x 100" }), `<video src="/videos/error.avi"></video>`],
  [() => video("error.avi", { size: "1,024x768" }), `<video src="/videos/error.avi"></video>`],
  [() => video("error.avi", { size: "768x1,024" }), `<video src="/videos/error.avi"></video>`],
  [() => video("error.avi", { size: "x" }), `<video src="/videos/error.avi"></video>`],
  [
    () => video("http://media.rubyonrails.org/video/rails_blog_2.mov"),
    `<video src="http://media.rubyonrails.org/video/rails_blog_2.mov"></video>`,
  ],
  [
    () => video("//media.rubyonrails.org/video/rails_blog_2.mov"),
    `<video src="//media.rubyonrails.org/video/rails_blog_2.mov"></video>`,
  ],
  [
    () => video("multiple.ogg", "multiple.avi"),
    `<video><source src="/videos/multiple.ogg" /><source src="/videos/multiple.avi" /></video>`,
  ],
  [
    () => video(["multiple.ogg", "multiple.avi"]),
    `<video><source src="/videos/multiple.ogg" /><source src="/videos/multiple.avi" /></video>`,
  ],
  [
    () => video(["multiple.ogg", "multiple.avi"], { size: "160x120", controls: true }),
    `<video controls="controls" height="120" width="160"><source src="/videos/multiple.ogg" /><source src="/videos/multiple.avi" /></video>`,
  ],
];

const AudioPathToTag = table(audioPath, media("audios", "wav"));
const PathToAudioToTag = table(pathToAudio, media("audios", "wav"));
const AudioUrlToTag = table(audioUrl, urls(media("audios", "wav")));
const UrlToAudioToTag = table(urlToAudio, urls(media("audios", "wav")));

const audio = (...args: unknown[]): unknown => audioTag.call(host, ...args);

const AudioLinkToTag: [() => unknown, string][] = [
  [() => audio("xml.wav"), `<audio src="/audios/xml.wav"></audio>`],
  [
    () => audio("rss.wav", { autoplay: true, controls: true }),
    `<audio autoplay="autoplay" controls="controls" src="/audios/rss.wav"></audio>`,
  ],
  [
    () => audio("http://media.rubyonrails.org/audio/rails_blog_2.mov"),
    `<audio src="http://media.rubyonrails.org/audio/rails_blog_2.mov"></audio>`,
  ],
  [
    () => audio("//media.rubyonrails.org/audio/rails_blog_2.mov"),
    `<audio src="//media.rubyonrails.org/audio/rails_blog_2.mov"></audio>`,
  ],
  [
    () => audio("audio.mp3", "audio.ogg"),
    `<audio><source src="/audios/audio.mp3" /><source src="/audios/audio.ogg" /></audio>`,
  ],
  [
    () => audio(["audio.mp3", "audio.ogg"]),
    `<audio><source src="/audios/audio.mp3" /><source src="/audios/audio.ogg" /></audio>`,
  ],
  [
    () => audio(["audio.mp3", "audio.ogg"], { preload: "none", controls: true }),
    `<audio preload="none" controls="controls"><source src="/audios/audio.mp3" /><source src="/audios/audio.ogg" /></audio>`,
  ],
];

const fonts: [string, string][] = [
  ["font.eot", "/fonts/font.eot"],
  ["font.eot#iefix", "/fonts/font.eot#iefix"],
  ["font.woff", "/fonts/font.woff"],
  ["font.ttf", "/fonts/font.ttf"],
  ["font.ttf?123", "/fonts/font.ttf?123"],
];
const fontUrls: [string, string, AssetPathOptions?][] = [
  ...urls(fonts),
  ["font.ttf", "http://assets.example.com/fonts/font.ttf", { host: "http://assets.example.com" }],
];
const FontPathToTag = table(fontPath, fonts);
const FontUrlToTag = table(fontUrl, fontUrls);
const UrlToFontToTag = table(urlToFont, fontUrls);

const pic = async (...args: unknown[]): Promise<unknown> => await pictureTag.call(host, ...args);
const picImg = (
  source: string,
  image: Record<string, unknown>,
  img: string,
): [() => unknown, string] => [() => pic(source, { image }), `<picture>${img}</picture>`];
const sources = `<source srcset="/images/picture.webp" type="image/webp" /><source srcset="/images/picture.png" type="image/png" />`;

const PictureLinkToTag: [() => unknown, string][] = [
  [() => pic("picture.webp"), `<picture><img src="/images/picture.webp" /></picture>`],
  picImg("gold.png", { size: "20" }, `<img height="20" src="/images/gold.png" width="20" />`),
  picImg("gold.png", { size: 20 }, `<img height="20" src="/images/gold.png" width="20" />`),
  picImg(
    "silver.png",
    { size: "90.9" },
    `<img height="90.9" src="/images/silver.png" width="90.9" />`,
  ),
  picImg(
    "silver.png",
    { size: 90.9 },
    `<img height="90.9" src="/images/silver.png" width="90.9" />`,
  ),
  picImg("gold.png", { size: "45x70" }, `<img height="70" src="/images/gold.png" width="45" />`),
  picImg("gold.png", { size: "45x70" }, `<img height="70" src="/images/gold.png" width="45" />`),
  picImg(
    "silver.png",
    { size: "67.12x74.09" },
    `<img height="74.09" src="/images/silver.png" width="67.12" />`,
  ),
  picImg(
    "silver.png",
    { size: "67.12x74.09" },
    `<img height="74.09" src="/images/silver.png" width="67.12" />`,
  ),
  picImg(
    "bronze.png",
    { size: "10x15.7" },
    `<img height="15.7" src="/images/bronze.png" width="10" />`,
  ),
  picImg(
    "bronze.png",
    { size: "10x15.7" },
    `<img height="15.7" src="/images/bronze.png" width="10" />`,
  ),
  picImg(
    "platinum.png",
    { size: "4.9x20" },
    `<img height="20" src="/images/platinum.png" width="4.9" />`,
  ),
  picImg(
    "platinum.png",
    { size: "4.9x20" },
    `<img height="20" src="/images/platinum.png" width="4.9" />`,
  ),
  picImg("error.png", { size: "45 x 70" }, `<img src="/images/error.png" />`),
  picImg("error.png", { size: "1,024x768" }, `<img src="/images/error.png" />`),
  picImg("error.png", { size: "768x1,024" }, `<img src="/images/error.png" />`),
  picImg("error.png", { size: "x" }, `<img src="/images/error.png" />`),
  [() => pic("google.com.png"), `<picture><img src="/images/google.com.png" /></picture>`],
  [() => pic("slash..png"), `<picture><img src="/images/slash..png" /></picture>`],
  [() => pic(".pdf.png"), `<picture><img src="/images/.pdf.png" /></picture>`],
  [
    () => pic("http://www.rubyonrails.com/images/rails.png"),
    `<picture><img src="http://www.rubyonrails.com/images/rails.png" /></picture>`,
  ],
  [
    () => pic("//www.rubyonrails.com/images/rails.png"),
    `<picture><img src="//www.rubyonrails.com/images/rails.png" /></picture>`,
  ],
  picImg("mouse.png", { alt: null }, `<img src="/images/mouse.png" />`),
  picImg(gif, { alt: null }, `<img src="${gif}" />`),
  [() => pic(""), `<picture><img src="" /></picture>`],
  [
    () => pic("picture.webp", "picture.png"),
    `<picture>${sources}<img src="/images/picture.png" /></picture>`,
  ],
  [
    () => pic("picture.webp", "picture.png", { class: "my-class" }),
    `<picture class="my-class">${sources}<img src="/images/picture.png" /></picture>`,
  ],
  [
    () => pic("picture.webp", "picture.png", { image: { alt: "Image" } }),
    `<picture>${sources}<img alt="Image" src="/images/picture.png" /></picture>`,
  ],
  [
    () => pic(["picture.webp", "picture.png"], { image: { alt: "Image" } }),
    `<picture>${sources}<img alt="Image" src="/images/picture.png" /></picture>`,
  ],
  [
    () =>
      pic({ class: "my-class" }, () =>
        (
          tag.call(host, "source", { srcset: imagePath.call(host, "picture.webp") }) as SafeBuffer
        ).plus(img("picture.png", { alt: "Image" })),
      ),
    `<picture class="my-class"><source srcset="/images/picture.webp" /><img alt="Image" src="/images/picture.png" /></picture>`,
  ],
  [
    () =>
      pic(() =>
        (
          tag.call(host, "source", {
            srcset: imagePath.call(host, "picture-small.webp"),
            media: "(min-width: 600px)",
          }) as SafeBuffer
        )
          .plus(tag.call(host, "source", { srcset: imagePath.call(host, "picture-big.webp") }))
          .plus(img("picture.png", { alt: "Image" })),
      ),
    `<picture><source srcset="/images/picture-small.webp" media="(min-width: 600px)" /><source srcset="/images/picture-big.webp" /><img alt="Image" src="/images/picture.png" /></picture>`,
  ],
];

const script = (...args: unknown[]): unknown => javascriptIncludeTag.call(host, ...args);

const JavascriptIncludeToTag: [() => unknown, string][] = [
  [() => script("bank"), '<script src="/javascripts/bank.js" ></script>'],
  [() => script("bank.js"), '<script src="/javascripts/bank.js" ></script>'],
  [
    () => script("bank", { lang: "vbscript" }),
    '<script lang="vbscript" src="/javascripts/bank.js" ></script>',
  ],
  [
    () => script("bank", { host: "assets.example.com" }),
    '<script src="http://assets.example.com/javascripts/bank.js"></script>',
  ],
  [() => script("http://example.com/all"), '<script src="http://example.com/all"></script>'],
  [() => script("http://example.com/all.js"), '<script src="http://example.com/all.js"></script>'],
  [() => script("//example.com/all.js"), '<script src="//example.com/all.js"></script>'],
];

const preload = (source: string, options?: Record<string, unknown>): unknown =>
  preloadLinkTag.call(host, source, options);

const PreloadLinkToTag: [() => unknown, string][] = [
  [
    () => preload("/application.js", { type: "module" }),
    '<link rel="modulepreload" href="/application.js" as="script" type="module" >',
  ],
  [
    () => preload("/styles/custom_theme.css"),
    '<link rel="preload" href="/styles/custom_theme.css" as="style" type="text/css" />',
  ],
  [
    () => preload("/videos/video.webm"),
    '<link rel="preload" href="/videos/video.webm" as="video" type="video/webm" />',
  ],
  [
    () => preload("/posts.json", { as: "fetch" }),
    '<link rel="preload" href="/posts.json" as="fetch" type="application/json" />',
  ],
  [
    () => preload("/users", { as: "fetch", type: "application/json" }),
    '<link rel="preload" href="/users" as="fetch" type="application/json" />',
  ],
  [
    () =>
      preload("//example.com/map?callback=initMap", {
        as: "fetch",
        type: "application/javascript",
      }),
    '<link rel="preload" href="//example.com/map?callback=initMap" as="fetch" type="application/javascript" />',
  ],
  [
    () => preload("//example.com/font.woff2"),
    '<link rel="preload" href="//example.com/font.woff2" as="font" type="font/woff2" crossorigin="anonymous"/>',
  ],
  [
    () => preload("//example.com/font.woff2", { crossorigin: "use-credentials" }),
    '<link rel="preload" href="//example.com/font.woff2" as="font" type="font/woff2" crossorigin="use-credentials" />',
  ],
  [
    () => preload("/media/audio.ogg", { nopush: true }),
    '<link rel="preload" href="/media/audio.ogg" as="audio" type="audio/ogg" />',
  ],
  [
    () =>
      preload("/style.css", { integrity: "sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs" }),
    '<link rel="preload" href="/style.css" as="style" type="text/css" integrity="sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs">',
  ],
  [
    () => preload("/sprite.svg"),
    '<link rel="preload" href="/sprite.svg" as="image" type="image/svg+xml">',
  ],
  [
    () => preload("/mb-icon.png"),
    '<link rel="preload" href="/mb-icon.png" as="image" type="image/png">',
  ],
  [
    () => preload("/hero-image.jpg", { fetchpriority: "high" }),
    '<link rel="preload" href="/hero-image.jpg" as="image" type="image/jpeg" fetchpriority="high">',
  ],
  [
    () => preload("/critical.css", { fetchpriority: "high" }),
    '<link rel="preload" href="/critical.css" as="style" type="text/css" fetchpriority="high">',
  ],
  [
    () => preload("/background.png", { fetchpriority: "low" }),
    '<link rel="preload" href="/background.png" as="image" type="image/png" fetchpriority="low">',
  ],
];

describe("AssetTagHelperTest", () => {
  beforeEach(() => {
    response.headers.clear();
    request.contentSecurityPolicyNonceDirectives = null;
  });

  it("autodiscovery link tag with unknown type but not pass type option key", async () => {
    await assertRaise([ArgumentError], {}, () => autoDiscoveryLinkTag.call(host, ":xml"));
  });

  it("autodiscovery link tag with unknown type", () => {
    const result = autoDiscoveryLinkTag.call(host, ":xml", "/feed.xml", {
      type: "application/xml",
    });
    const expected = `<link href="/feed.xml" rel="alternate" title="XML" type="application/xml" />`;
    assertDomEqual(expected, result);
  });

  it("asset path tag", () => {
    AssetPathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("asset path tag raises an error for nil source", () => {
    let e!: Error;
    try {
      assetPath.call(host, null);
    } catch (error) {
      e = error as Error;
    }
    expect(() => assetPath.call(host, null)).toThrow(ArgumentError);
    expect(e.message).toEqual("nil is not a valid asset source");
  });

  it("asset path tag to not create duplicate slashes", () => {
    const controller = {
      computeAssetPath,
      publicComputeAssetPath,
      request,
      config: { assetHost: "host/" } as Record<string, string>,
    } as unknown as AssetUrlHelperHost & { config: Record<string, string> };
    assertDomEqual("http://host/foo", assetPath.call(controller, "foo"));

    controller.config["relativeUrlRoot"] = "/some/root/";
    assertDomEqual("http://host/some/root/foo", assetPath.call(controller, "foo"));
  });

  it("auto discovery link tag", () => {
    AutoDiscoveryToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("javascript path", () => {
    JavascriptPathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to javascript alias for javascript path", () => {
    PathToJavascriptToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("javascript url", () => {
    JavascriptUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to javascript alias for javascript url", () => {
    UrlToJavascriptToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("stylesheet path", () => {
    StylePathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to stylesheet alias for stylesheet path", () => {
    PathToStyleToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("stylesheet url", () => {
    StyleUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to stylesheet alias for stylesheet url", () => {
    UrlToStyleToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("javascript include tag", () => {
    JavascriptIncludeToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("javascript include tag with missing source", async () => {
    await assertNothingRaised(() => {
      javascriptIncludeTag.call(host, "missing_security_guard");
    });

    await assertNothingRaised(() => {
      javascriptIncludeTag.call(host, "http://example.com/css/missing_security_guard");
    });
  });

  it("javascript include tag is html safe", () => {
    assertPredicate(javascriptIncludeTag.call(host, "prototype"), isHtmlSafe);
  });

  it("javascript include tag relative protocol", () => {
    const withAssetHost = { ...host, config: { assetHost: "assets.example.com" } };
    assertDomEqual(
      '<script src="//assets.example.com/javascripts/prototype.js"></script>',
      javascriptIncludeTag.call(withAssetHost, "prototype", { protocol: ":relative" }),
    );
  });

  it("javascript include tag default protocol", () => {
    const withAssetHost = {
      ...host,
      config: { assetHost: "assets.example.com", defaultAssetHostProtocol: ":relative" },
    };
    assertDomEqual(
      '<script src="//assets.example.com/javascripts/prototype.js"></script>',
      javascriptIncludeTag.call(withAssetHost, "prototype"),
    );
  });

  it("javascript include tag nonce", () => {
    assertDomEqual(
      '<script src="/javascripts/bank.js" nonce="iyhD0Yc0W+c="></script>',
      javascriptIncludeTag.call(host, "bank", { nonce: true }),
    );
  });

  it("javascript include tag nonce with auto nonce", () => {
    withAutoIncludeNonceForScripts(() => {
      assertDomEqual(
        '<script src="/javascripts/bank.js" nonce="iyhD0Yc0W+c="></script>',
        javascriptIncludeTag.call(host, "bank"),
      );
    });
  });

  it("javascript include tag nonce false", () => {
    assertDomEqual(
      '<script src="/javascripts/bank.js"></script>',
      javascriptIncludeTag.call(host, "bank", { nonce: false }),
    );
  });

  it("stylesheet link tag", () => {
    StyleLinkToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("stylesheet link tag nonce", () => {
    assertDomEqual(
      '<link rel="stylesheet" href="/stylesheets/foo.css" nonce="iyhD0Yc0W+c="></link>',
      stylesheetLinkTag.call(host, "foo.css", { nonce: true }),
    );
  });

  it("stylesheet link tag nonce with auto nonce", () => {
    withAutoIncludeNonceForStyles(() => {
      assertDomEqual(
        '<link rel="stylesheet" href="/stylesheets/foo.css" nonce="iyhD0Yc0W+c="></link>',
        stylesheetLinkTag.call(host, "foo.css"),
      );
    });
  });

  it("stylesheet link tag nonce false", () => {
    assertDomEqual(
      '<link rel="stylesheet" href="/stylesheets/foo.css"></link>',
      stylesheetLinkTag.call(host, "foo.css", { nonce: false }),
    );
  });

  it("stylesheet link tag with missing source", async () => {
    await assertNothingRaised(() => {
      stylesheetLinkTag.call(host, "missing_security_guard");
    });

    await assertNothingRaised(() => {
      stylesheetLinkTag.call(host, "http://example.com/css/missing_security_guard");
    });
  });

  it("stylesheet link tag without request", () => {
    const withoutRequest = { ...host, request: null };
    assertDomEqual(
      '<link rel="stylesheet" href="/stylesheets/foo.css" />',
      stylesheetLinkTag.call(withoutRequest, "foo.css"),
    );
  });

  it("stylesheet link tag is html safe", () => {
    assertPredicate(stylesheetLinkTag.call(host, "dir/file"), isHtmlSafe);
    assertPredicate(stylesheetLinkTag.call(host, "dir/other/file", "dir/file2"), isHtmlSafe);
  });

  it("stylesheet link tag escapes options", () => {
    assertDomEqual(
      '<link href="/file.css" media="&lt;script&gt;" rel="stylesheet" />',
      stylesheetLinkTag.call(host, "/file", { media: "<script>" }),
    );
  });

  it("stylesheet link tag should not output the same asset twice", () => {
    assertDomEqual(
      '<link href="/stylesheets/wellington.css" rel="stylesheet" />\n<link href="/stylesheets/amsterdam.css" rel="stylesheet" />',
      stylesheetLinkTag.call(host, "wellington", "wellington", "amsterdam"),
    );
  });

  it("stylesheet link tag with relative protocol", () => {
    const withAssetHost = { ...host, config: { assetHost: "assets.example.com" } };
    assertDomEqual(
      '<link href="//assets.example.com/stylesheets/wellington.css" rel="stylesheet" />',
      stylesheetLinkTag.call(withAssetHost, "wellington", { protocol: ":relative" }),
    );
  });

  it("stylesheet link tag with default protocol", () => {
    const withAssetHost = {
      ...host,
      config: { assetHost: "assets.example.com", defaultAssetHostProtocol: ":relative" },
    };
    assertDomEqual(
      '<link href="//assets.example.com/stylesheets/wellington.css" rel="stylesheet" />',
      stylesheetLinkTag.call(withAssetHost, "wellington"),
    );
  });

  it("stylesheet link tag with configured stylesheet media default", () => {
    const originalDefaultMedia = applyStylesheetMediaDefault;
    setApplyStylesheetMediaDefault(true);
    try {
      assertDomEqual(
        '<link href="/file.css" media="screen" rel="stylesheet" />',
        stylesheetLinkTag.call(host, "/file"),
      );
      assertDomEqual(
        '<link href="/file.css" media="all" rel="stylesheet" />',
        stylesheetLinkTag.call(host, "/file", { media: "all" }),
      );
    } finally {
      setApplyStylesheetMediaDefault(originalDefaultMedia);
    }
  });

  it("stylesheet link tag without default extension applied", () => {
    assertDomEqual(
      '<link href="/stylesheets/wellington.less" rel="stylesheet" />',
      stylesheetLinkTag.call(host, "wellington.less", { extname: false }),
    );
  });

  it("javascript include tag without default extension applied", () => {
    assertDomEqual(
      '<script src="/javascripts/foo.jsx"></script>',
      javascriptIncludeTag.call(host, "foo.jsx", { extname: false }),
    );
  });

  it("javascript include tag without request", () => {
    const withoutRequest = { ...host, request: null };
    assertDomEqual(
      '<script src="/javascripts/foo.js"></script>',
      javascriptIncludeTag.call(withoutRequest, "foo.js"),
    );
  });

  it("should set preload links", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css");
      javascriptIncludeTag.call(host, "http://example.com/all.js");
      const expected =
        "<http://example.com/style.css>; rel=preload; as=style; nopush,<http://example.com/all.js>; rel=preload; as=script; nopush";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should not set preload links for data url", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "data:text/css;base64,YWxlcnQoIkhlbGxvIik7");
      javascriptIncludeTag.call(host, "data:text/javascript;base64,YWxlcnQoIkhlbGxvIik7");
      assertNil(response.headers.get("link"));
    });
  });

  it("should not set preload links if opted out at invokation", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css", { preloadLinksHeader: false });
      javascriptIncludeTag.call(host, "http://example.com/all.js", { preloadLinksHeader: false });
      assertNil(response.headers.get("link"));
    });
  });

  it("should set preload links if opted in at invokation", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css", { preloadLinksHeader: true });
      javascriptIncludeTag.call(host, "http://example.com/all.js", { preloadLinksHeader: true });
      const expected =
        "<http://example.com/style.css>; rel=preload; as=style; nopush,<http://example.com/all.js>; rel=preload; as=script; nopush";
      assertEqual(expected, response.headers.get("link"));
    }, false);
  });

  it("should generate links under the max size", () => {
    withPreloadLinksHeader(() => {
      for (let i = 0; i < 100; i++) {
        stylesheetLinkTag.call(host, `http://example.com/style.css?${i}`);
        javascriptIncludeTag.call(host, `http://example.com/all.js?${i}`);
      }
      const links = response.headers.get("link")!.split(",").length - 1;
      assertEqual(14, links);
    });
  });

  it("should not preload links with defer", () => {
    withPreloadLinksHeader(() => {
      javascriptIncludeTag.call(host, "http://example.com/all.js", { defer: true });
      assertNil(response.headers.get("link"));
    });
  });

  it("should allow caller to remove nopush", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css", { nopush: false });
      javascriptIncludeTag.call(host, "http://example.com/all.js", { nopush: false });
      const expected =
        "<http://example.com/style.css>; rel=preload; as=style,<http://example.com/all.js>; rel=preload; as=script";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload links with cross origin", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css", {
        crossorigin: "use-credentials",
      });
      javascriptIncludeTag.call(host, "http://example.com/all.js", { crossorigin: true });
      const expected =
        "<http://example.com/style.css>; rel=preload; as=style; crossorigin=use-credentials; nopush,<http://example.com/all.js>; rel=preload; as=script; crossorigin=anonymous; nopush";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload links with rel modulepreload", () => {
    withPreloadLinksHeader(() => {
      javascriptIncludeTag.call(host, "http://example.com/all.js", { type: "module" });
      const expected = "<http://example.com/all.js>; rel=modulepreload; as=script; nopush";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload early hints with rel modulepreload", () => {
    withPreloadLinksHeader(() => {
      preloadLinkTag.call(host, "http://example.com/all.js", { type: "module" });
      const expected = "<http://example.com/all.js>; rel=modulepreload; as=script; type=module";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload links with integrity hashes", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css", {
        integrity: "sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs",
      });
      javascriptIncludeTag.call(host, "http://example.com/all.js", {
        integrity: "sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs",
      });
      const expected =
        "<http://example.com/style.css>; rel=preload; as=style; integrity=sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs; nopush,<http://example.com/all.js>; rel=preload; as=script; integrity=sha256-AbpHGcgLb+kRsJGnwFEktk7uzpZOCcBY74+YBdrKVGs; nopush";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload links with nonce", () => {
    request.contentSecurityPolicyNonceDirectives = ["script-src"];
    withPreloadLinksHeader(() => {
      preloadLinkTag.call(host, "http://example.com/preload.js");
      stylesheetLinkTag.call(host, "http://example.com/style.css", { nonce: true });
      javascriptIncludeTag.call(host, "http://example.com/all.js", { nonce: true });
      const expected =
        "<http://example.com/preload.js>; rel=preload; as=script; type=text/javascript; nonce=iyhD0Yc0W+c=,<http://example.com/style.css>; rel=preload; as=style; nonce=iyhD0Yc0W+c=; nopush,<http://example.com/all.js>; rel=preload; as=script; nonce=iyhD0Yc0W+c=; nopush";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("should set preload link tag nonce if listed in csp directives", () => {
    request.contentSecurityPolicyNonceDirectives = ["script-src"];
    assertEqual(
      '<link rel="preload" href="/application.js" as="script" type="text/javascript" nonce="iyhD0Yc0W+c=">',
      String(preloadLinkTag.call(host, "/application.js")),
    );
    assertEqual(
      '<link rel="preload" href="/style.css" as="style" type="text/css">',
      String(preloadLinkTag.call(host, "/style.css")),
    );

    request.contentSecurityPolicyNonceDirectives = ["style-src"];
    assertEqual(
      '<link rel="preload" href="/application.js" as="script" type="text/javascript">',
      String(preloadLinkTag.call(host, "/application.js")),
    );
    assertEqual(
      '<link rel="preload" href="/style.css" as="style" type="text/css" nonce="iyhD0Yc0W+c=">',
      String(preloadLinkTag.call(host, "/style.css")),
    );
  });

  it("should not preload links when disabled", () => {
    withPreloadLinksHeader(() => {
      stylesheetLinkTag.call(host, "http://example.com/style.css");
      javascriptIncludeTag.call(host, "http://example.com/all.js");
      assertNil(response.headers.get("link"));
    }, false);
  });

  it("should set preload links with fetchpriority", () => {
    withPreloadLinksHeader(() => {
      preloadLinkTag.call(host, "http://example.com/hero.jpg", { fetchpriority: "high" });
      preloadLinkTag.call(host, "http://example.com/background.png", { fetchpriority: "low" });
      const expected =
        "<http://example.com/hero.jpg>; rel=preload; as=image; type=image/jpeg; fetchpriority=high,<http://example.com/background.png>; rel=preload; as=image; type=image/png; fetchpriority=low";
      assertEqual(expected, response.headers.get("link"));
    });
  });

  it("preload link tag fetchpriority html and header consistency", () => {
    withPreloadLinksHeader(() => {
      const htmlTag = preloadLinkTag.call(host, "http://example.com/critical.css", {
        fetchpriority: "high",
      });
      assertMatch(/fetchpriority="high"/, String(htmlTag));

      const expectedHeader =
        "<http://example.com/critical.css>; rel=preload; as=style; type=text/css; fetchpriority=high";
      assertEqual(expectedHeader, response.headers.get("link"));
    });
  });

  it("image path", () => {
    ImagePathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to image alias for image path", () => {
    PathToImageToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("image url", () => {
    ImageUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to image alias for image url", () => {
    UrlToImageToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("image tag", () => {
    ImageLinkToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("preload link tag", () => {
    PreloadLinkToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("image tag does not modify options", () => {
    const options = { size: "16x10" };
    imageTag.call(host, "icon", options);
    expect(options).toEqual({ size: "16x10" });
  });

  it("image tag with whitespace attribute name generates valid markup", () => {
    const html = imageTag.call(host, "/nonexistent.png", { " ": "/onerror=alert(1)//" });
    const fragment = HTML5.DocumentFragment.parse(String(html));
    const attrs = fragment.atCss("img")!.attributeNodes.map((a: { name: string }) => a.name);
    expect(attrs).toEqual(["src"]);
  });

  it("image tag raises an error for competing size arguments", async () => {
    const exception = await assertRaise([ArgumentError], {}, () =>
      imageTag.call(host, "gold.png", { height: "100", width: "200", size: "45x70" }),
    );

    expect(exception.message).toEqual("Cannot pass a :size option with a :height or :width option");
  });

  it("image tag loading attribute default value", () => {
    const originalImageLoading = imageLoading;
    setImageLoading("lazy");
    try {
      assertDomEqual(`<img src="" loading="lazy" />`, imageTag.call(host, ""));
      assertDomEqual(
        `<img src="" loading="eager" />`,
        imageTag.call(host, "", { loading: "eager" }),
      );
    } finally {
      setImageLoading(originalImageLoading);
    }
  });

  it("favicon link tag", () => {
    FaviconLinkToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("image tag decoding attribute default value", () => {
    const originalImageDecoding = imageDecoding;
    setImageDecoding("async");
    try {
      assertDomEqual(`<img src="" decoding="async" />`, imageTag.call(host, ""));
      assertDomEqual(
        `<img src="" decoding="sync" />`,
        imageTag.call(host, "", { decoding: "sync" }),
      );
    } finally {
      setImageDecoding(originalImageDecoding);
    }
  });

  it("picture path", () => {
    PicturePathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to picture alias for picture path", () => {
    PathToPictureToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("picture url", () => {
    PictureUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to picture alias for picture url", () => {
    UrlToPictureToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("picture tag", async () => {
    for (const [method, tag] of PictureLinkToTag) assertDomEqual(tag, await method());
  });

  it("video path", () => {
    VideoPathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to video alias for video path", () => {
    PathToVideoToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("video url", () => {
    VideoUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to video alias for video url", () => {
    UrlToVideoToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("video tag", async () => {
    for (const [method, tag] of VideoLinkToTag) assertDomEqual(tag, await method());
  });

  it("audio path", () => {
    AudioPathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("path to audio alias for audio path", () => {
    PathToAudioToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("audio url", () => {
    AudioUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to audio alias for audio url", () => {
    UrlToAudioToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("audio tag", async () => {
    for (const [method, tag] of AudioLinkToTag) assertDomEqual(tag, await method());
  });

  it("font path", () => {
    FontPathToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("font url", () => {
    FontUrlToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("url to font alias for font url", () => {
    UrlToFontToTag.forEach(([method, tag]) => assertDomEqual(tag, method()));
  });

  it("video audio tag does not modify options", async () => {
    const options = { autoplay: true };
    await videoTag.call(host, "video", options);
    assertEqual({ autoplay: true }, options);
    await audioTag.call(host, "audio", options);
    assertEqual({ autoplay: true }, options);
  });

  it("image tag interpreting email cid correctly", () => {
    expect(String(imageTag.call(host, "cid:thi%25%25sis@acontentid"))).toEqual(
      '<img src="cid:thi%25%25sis@acontentid" />',
    );
  });

  it("image tag interpreting email adding optional alt tag", () => {
    expect(String(imageTag.call(host, "cid:thi%25%25sis@acontentid", { alt: "Image" }))).toEqual(
      '<img alt="Image" src="cid:thi%25%25sis@acontentid" />',
    );
  });

  it("compute asset public path", () => {
    assertEqual("/robots.txt", computeAssetPath.call(host, "robots.txt"));
    assertEqual("/robots.txt", computeAssetPath.call(host, "/robots.txt"));
    assertEqual(
      "/javascripts/foo.js",
      computeAssetPath.call(host, "foo.js", { type: "javascript" }),
    );
    assertEqual(
      "/javascripts/foo.js",
      computeAssetPath.call(host, "/foo.js", { type: "javascript" }),
    );
    assertEqual(
      "/stylesheets/foo.css",
      computeAssetPath.call(host, "foo.css", { type: "stylesheet" }),
    );
  });

  it("image path with blank placeholder", () => {
    const placeholderImage = { isBlank: () => true, toString: () => "no-image-yet.png" };
    assertEqual(
      "/images/no-image-yet.png",
      imagePath.call(host, placeholderImage as unknown as string),
    );
  });

  it("image path with asset host proc returning nil", () => {
    const controller = {
      ...host,
      config: {
        assetHost: (source: string) => {
          if (!source.endsWith("tiff")) {
            return "cdn.example.com";
          }
        },
      },
    } as unknown as AssetUrlHelperHost;

    assertEqual("/images/file.tiff", imagePath.call(controller, "file.tiff"));
    assertEqual("http://cdn.example.com/images/file.png", imagePath.call(controller, "file.png"));
  });

  it("image url with asset host proc returning nil", () => {
    const controller = {
      ...host,
      config: { assetHost: () => null },
      request: { baseUrl: "http://www.example.com", scriptName: null },
    } as unknown as AssetUrlHelperHost;

    assertEqual("/images/rails.png", imagePath.call(controller, "rails.png"));
    assertEqual("http://www.example.com/images/rails.png", imageUrl.call(controller, "rails.png"));
  });

  it("caching image path with caching and proc asset host using request", () => {
    let ssl = false;
    const controller = {
      ...host,
      request: { ...request, isSsl: () => ssl, hostWithPort: () => "localhost" },
      config: {
        assetHost: (
          source: string,
          request: { isSsl(): boolean; protocol: string; hostWithPort(): string },
        ) => {
          if (request.isSsl()) {
            return `${request.protocol}${request.hostWithPort()}`;
          } else {
            return `${request.protocol}assets${source.length}.example.com`;
          }
        },
      },
    } as unknown as AssetUrlHelperHost;

    assertEqual(
      "http://assets15.example.com/images/xml.png",
      imagePath.call(controller, "xml.png"),
    );

    ssl = true;
    assertEqual("http://localhost/images/xml.png", imagePath.call(controller, "xml.png"));
  });

  it("should not modify source string", () => {
    const source = "/images/rails.png";
    const copy = source;
    imageTag.call(host, source);
    expect(source).toEqual(copy);
  });
});

describe("AssetTagHelperNonVhostTest", () => {
  type Controller = AssetTagHelperHost & { config: Record<string, unknown> };
  let controller: Controller;
  const gopher = "gopher://assets.example.com/collaboration/hieraki";
  const rss =
    '<link href="http://www.example.com/collaboration/hieraki" rel="alternate" title="RSS" type="application/rss+xml" />';

  beforeEach(() => {
    controller = {
      computeAssetPath,
      publicComputeAssetPath,
      config: { relativeUrlRoot: "/collaboration/hieraki" },
      request: {
        protocol: "gopher://",
        baseUrl: "gopher://www.example.com",
        sendEarlyHints() {},
      },
      urlFor: (_options: unknown) => "http://www.example.com/collaboration/hieraki",
    } as unknown as Controller;
  });

  it("should compute proper path", () => {
    assertDomEqual(rss, autoDiscoveryLinkTag.call(controller));
    assertDomEqual(
      "/collaboration/hieraki/javascripts/xmlhr.js",
      javascriptPath.call(controller, "xmlhr"),
    );
    assertDomEqual(
      "/collaboration/hieraki/stylesheets/style.css",
      stylesheetPath.call(controller, "style"),
    );
    assertDomEqual("/collaboration/hieraki/images/xml.png", imagePath.call(controller, "xml.png"));
  });

  it("should return nothing if asset host isnt configured", () => {
    assertNil(computeAssetHost.call(controller, "foo"));
  });

  it("should current request host is always returned for request", () => {
    assertEqual(
      "gopher://www.example.com",
      computeAssetHost.call(controller, "foo", { protocol: ":request" }),
    );
  });

  it("should return custom host if passed in options", () => {
    assertEqual(
      "http://custom.example.com",
      computeAssetHost.call(controller, "foo", { host: "http://custom.example.com" }),
    );
  });

  it("should ignore relative root path on complete url", () => {
    assertDomEqual(
      "http://www.example.com/images/xml.png",
      imagePath.call(controller, "http://www.example.com/images/xml.png"),
    );
  });

  it("should return simple string asset host", () => {
    controller.config.assetHost = "assets.example.com";
    assertEqual("gopher://assets.example.com", computeAssetHost.call(controller, "foo"));
  });

  it("should return relative asset host", () => {
    controller.config.assetHost = "assets.example.com";
    assertEqual(
      "//assets.example.com",
      computeAssetHost.call(controller, "foo", { protocol: ":relative" }),
    );
  });

  it("should return custom protocol asset host", () => {
    controller.config.assetHost = "assets.example.com";
    assertEqual(
      "ftp://assets.example.com",
      computeAssetHost.call(controller, "foo", { protocol: "ftp" }),
    );
  });

  it("should compute proper path with asset host", () => {
    controller.config.assetHost = "assets.example.com";
    assertDomEqual(rss, autoDiscoveryLinkTag.call(controller));
    assertDomEqual(`${gopher}/javascripts/xmlhr.js`, javascriptPath.call(controller, "xmlhr"));
    assertDomEqual(`${gopher}/stylesheets/style.css`, stylesheetPath.call(controller, "style"));
    assertDomEqual(`${gopher}/images/xml.png`, imagePath.call(controller, "xml.png"));
  });

  it("should compute proper path with asset host and default protocol", () => {
    controller.config.assetHost = "assets.example.com";
    controller.config.defaultAssetHostProtocol = ":request";
    assertDomEqual(`${gopher}/javascripts/xmlhr.js`, javascriptPath.call(controller, "xmlhr"));
    assertDomEqual(`${gopher}/stylesheets/style.css`, stylesheetPath.call(controller, "style"));
    assertDomEqual(`${gopher}/images/xml.png`, imagePath.call(controller, "xml.png"));
  });

  it("should compute proper url with asset host", () => {
    controller.config.assetHost = "assets.example.com";
    assertDomEqual(rss, autoDiscoveryLinkTag.call(controller));
    assertDomEqual(`${gopher}/javascripts/xmlhr.js`, javascriptUrl.call(controller, "xmlhr"));
    assertDomEqual(`${gopher}/stylesheets/style.css`, stylesheetUrl.call(controller, "style"));
    assertDomEqual(`${gopher}/images/xml.png`, imageUrl.call(controller, "xml.png"));
  });

  it("should compute proper url with asset host and default protocol", () => {
    controller.config.assetHost = "assets.example.com";
    controller.config.defaultAssetHostProtocol = ":request";
    assertDomEqual(`${gopher}/javascripts/xmlhr.js`, javascriptUrl.call(controller, "xmlhr"));
    assertDomEqual(`${gopher}/stylesheets/style.css`, stylesheetUrl.call(controller, "style"));
    assertDomEqual(`${gopher}/images/xml.png`, imageUrl.call(controller, "xml.png"));
  });

  it("should return asset host with protocol", () => {
    controller.config.assetHost = "http://assets.example.com";
    assertEqual("http://assets.example.com", computeAssetHost.call(controller, "foo"));
  });

  it("should ignore asset host on complete url", () => {
    controller.config.assetHost = "http://assets.example.com";
    assertDomEqual(
      '<link href="http://bar.example.com/stylesheets/style.css" rel="stylesheet" />',
      stylesheetLinkTag.call(controller, "http://bar.example.com/stylesheets/style.css"),
    );
  });

  it("should ignore asset host on scheme relative url", () => {
    controller.config.assetHost = "http://assets.example.com";
    assertDomEqual(
      '<link href="//bar.example.com/stylesheets/style.css" rel="stylesheet" />',
      stylesheetLinkTag.call(controller, "//bar.example.com/stylesheets/style.css"),
    );
  });

  it("should wildcard asset host", () => {
    controller.config.assetHost = "http://a%d.example.com";
    assertMatch(/http:\/\/a[0123]\.example\.com/, computeAssetHost.call(controller, "foo")!);
  });

  it("should wildcard asset host between zero and four", () => {
    controller.config.assetHost = "http://a%d.example.com";
    assertMatch(
      /http:\/\/a[0123]\.example\.com\/collaboration\/hieraki\/images\/xml\.png/,
      imagePath.call(controller, "xml.png"),
    );
    assertMatch(
      /http:\/\/a[0123]\.example\.com\/collaboration\/hieraki\/images\/xml\.png/,
      imageUrl.call(controller, "xml.png"),
    );
  });

  it("asset host without protocol should be protocol relative", () => {
    controller.config.assetHost = "a.example.com";
    assertEqual(
      "gopher://a.example.com/collaboration/hieraki/images/xml.png",
      imagePath.call(controller, "xml.png"),
    );
    assertEqual(
      "gopher://a.example.com/collaboration/hieraki/images/xml.png",
      imageUrl.call(controller, "xml.png"),
    );
  });

  it("asset host without protocol should be protocol relative even if path present", () => {
    controller.config.assetHost = "a.example.com/files/go/here";
    assertEqual(
      "gopher://a.example.com/files/go/here/collaboration/hieraki/images/xml.png",
      imagePath.call(controller, "xml.png"),
    );
    assertEqual(
      "gopher://a.example.com/files/go/here/collaboration/hieraki/images/xml.png",
      imageUrl.call(controller, "xml.png"),
    );
  });

  it("assert css and js of the same name return correct extension", () => {
    assertDomEqual(
      "/collaboration/hieraki/javascripts/foo.js",
      javascriptPath.call(controller, "foo"),
    );
    assertDomEqual(
      "/collaboration/hieraki/stylesheets/foo.css",
      stylesheetPath.call(controller, "foo"),
    );
  });
});

describe("AssetTagHelperWithoutRequestTest", () => {
  const withoutRequest = { computeAssetPath, publicComputeAssetPath } as AssetTagHelperHost;

  it("stylesheet link tag without request", () => {
    assertDomEqual(
      '<link rel="stylesheet" href="/stylesheets/foo.css" />',
      stylesheetLinkTag.call(withoutRequest, "foo.css"),
    );
  });

  it("javascript include tag without request", () => {
    assertDomEqual(
      '<script src="/javascripts/foo.js"></script>',
      javascriptIncludeTag.call(withoutRequest, "foo.js"),
    );
  });
});

describe("AssetTagHelperWithStreamingRequest", () => {
  const streaming = { ...host, response: { ...response, isSending: true } };

  it("stylesheet link tag with streaming", () => {
    withPreloadLinksHeader(() => {
      assertDomEqual(
        '<link rel="stylesheet" href="/stylesheets/foo.css" />',
        stylesheetLinkTag.call(streaming, "foo.css"),
      );
    });
  });

  it("javascript include tag with streaming", () => {
    withPreloadLinksHeader(() => {
      assertDomEqual(
        '<script src="/javascripts/foo.js"></script>',
        javascriptIncludeTag.call(streaming, "foo.js"),
      );
    });
  });
});

describe("AssetUrlHelperControllerTest", () => {
  const controller = {
    computeAssetPath,
    publicComputeAssetPath,
    request: {
      scriptName: null,
      protocol: "http://",
      isSsl: () => false,
      hostWithPort: "www.example.com",
      baseUrl: "http://www.example.com",
    },
  } as unknown as AssetUrlHelperHost;

  it("asset path", () => {
    assertEqual("/foo", assetPath.call(controller, "foo"));
  });

  it("asset url", () => {
    assertEqual("http://www.example.com/foo", assetUrl.call(controller, "foo"));
  });
});

describe("AssetUrlHelperEmptyModuleTest", () => {
  let module: AssetUrlHelperHost & Record<string, unknown>;

  beforeEach(() => {
    module = { computeAssetPath, publicComputeAssetPath };
  });

  it("asset path", () => {
    assertEqual("/foo", assetPath.call(module, "foo"));
  });

  it("asset url", () => {
    assertEqual("/foo", assetUrl.call(module, "foo"));
  });

  it("asset url with request", () => {
    module.request = { baseUrl: "http://www.example.com", scriptName: null } as never;

    expect(module.request).toBeTruthy();
    assertEqual("http://www.example.com/foo", assetUrl.call(module, "foo"));
  });

  it("asset url with config asset host", () => {
    module.config = { assetHost: "http://www.example.com" };

    expect((module.config as { assetHost: string }).assetHost).toBeTruthy();
    assertEqual("http://www.example.com/foo", assetUrl.call(module, "foo"));
  });

  it("asset url with custom asset host", () => {
    module.config = { assetHost: "http://www.example.com" };

    expect((module.config as { assetHost: string }).assetHost).toBeTruthy();
    assertEqual(
      "http://custom.example.com/foo",
      assetUrl.call(module, "foo", { host: "http://custom.example.com" }),
    );
  });
});
