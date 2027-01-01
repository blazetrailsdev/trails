import {
  SafeBuffer,
  extractOptionsBang,
  htmlSafe,
  isBlank,
  isPlainObject,
  isPresent,
  presenceIn,
  stringifyKeys,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjRespondTo, rtest, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { include, defineModule } from "@blazetrails/ruby-compat/include";
import { Template } from "../template.js";
import {
  pathToAsset,
  pathToImage,
  pathToJavascript,
  pathToStylesheet,
  type AssetPathOptions,
  type AssetUrlHelperHost,
  AssetUrlHelper,
} from "./asset-url-helper.js";
import { capture, type CaptureHelperHost } from "./capture-helper.js";
import { safeJoin } from "./output-safety-helper.js";
import {
  contentTag,
  tag,
  type HtmlAttributes,
  type TagBuilder,
  type TagHelperHost,
  TagHelper,
} from "./tag-helper.js";
import type { UrlForHashOptions } from "../routing-url-for.js";

export let imageLoading: string | null = null;

export let imageDecoding: string | null = null;

export let preloadLinksHeader: boolean | null = null;

export let applyStylesheetMediaDefault: boolean | null = null;

export let autoIncludeNonceForScripts: boolean | null = null;

export let autoIncludeNonceForStyles: boolean | null = null;

export function setImageLoading(value: string | null): void {
  imageLoading = value;
}

export function setImageDecoding(value: string | null): void {
  imageDecoding = value;
}

export function setPreloadLinksHeader(value: boolean | null): void {
  preloadLinksHeader = value;
}

export function setApplyStylesheetMediaDefault(value: boolean | null): void {
  applyStylesheetMediaDefault = value;
}

export function setAutoIncludeNonceForScripts(value: boolean | null): void {
  autoIncludeNonceForScripts = value;
}

export function setAutoIncludeNonceForStyles(value: boolean | null): void {
  autoIncludeNonceForStyles = value;
}

export const MAX_HEADER_SIZE = 1_000;

interface PreloadHeaderHost {
  request?: {
    sendEarlyHints(links: Record<string, string>): void;
    contentSecurityPolicyNonceDirectives?: readonly string[] | null;
  } | null;
  response?: {
    readonly isSending: boolean;
    headers: { get(key: string): string | undefined; set(key: string, value: string): void };
  } | null;
}

export type AssetTagHelperHost = AssetUrlHelperHost &
  TagHelperHost &
  PreloadHeaderHost & {
    contentTag: typeof contentTag;
    contentSecurityPolicyNonce?(): string | null;
    polymorphicUrl?(record: unknown): string;
    urlFor(options: unknown): string;
  };

type SourcePathOptions = Pick<AssetPathOptions, "protocol" | "extname" | "host"> & {
  skipPipeline?: boolean | null;
};

type PreloadOptions = {
  preloadLinksHeader?: boolean | null;
  nopush?: boolean | null;
  crossorigin?: string | boolean | null;
  integrity?: unknown;
  nonce?: string | boolean | null;
};

export type JavascriptIncludeTagOptions = SourcePathOptions & PreloadOptions & HtmlAttributes;

export type StylesheetLinkTagOptions = SourcePathOptions & PreloadOptions & HtmlAttributes;

export type AutoDiscoveryLinkTagOptions = {
  rel?: unknown;
  type?: unknown;
  title?: unknown;
};

export type FaviconLinkTagOptions = {
  skipPipeline?: boolean | null;
} & HtmlAttributes;

export type PreloadLinkTagOptions = {
  skipPipeline?: boolean | null;
  type?: string | null;
  as?: string | null;
  crossorigin?: string | boolean | null;
  integrity?: unknown;
  fetchpriority?: unknown;
  nopush?: boolean | null;
} & HtmlAttributes;

export type ImageTagOptions = {
  skipPipeline?: boolean | null;
  size?: string | number | false | null;
  srcset?:
    string | Record<string, unknown> | readonly (readonly [string, unknown])[] | false | null;
  loading?: unknown;
  decoding?: unknown;
} & HtmlAttributes;

export type PictureTagOptions = {
  image?: ImageTagOptions | null;
  skipPipeline?: boolean | null;
} & HtmlAttributes;

export type VideoTagOptions = {
  skipPipeline?: boolean | null;
  posterSkipPipeline?: boolean | null;
  size?: string | number | false | null;
} & HtmlAttributes;

export type AudioTagOptions = {
  skipPipeline?: boolean | null;
} & HtmlAttributes;

export function javascriptIncludeTag(
  this: AssetTagHelperHost,
  ...sources: [...sources: unknown[], options: JavascriptIncludeTagOptions]
): SafeBuffer;
export function javascriptIncludeTag(this: AssetTagHelperHost, ...sources: unknown[]): SafeBuffer;
export function javascriptIncludeTag(this: AssetTagHelperHost, ...sources: unknown[]): SafeBuffer {
  const options = stringifyKeys(extractOptionsBang(sources));
  const pathOptions = extractBang(options, [
    "protocol",
    "extname",
    "host",
    "skipPipeline",
  ]) as AssetPathOptions;
  const preloadLinks: string[] = [];
  const usePreloadLinksHeader =
    options["preloadLinksHeader"] === null || options["preloadLinksHeader"] === undefined
      ? preloadLinksHeader
      : (deleteKey(options, "preloadLinksHeader") as boolean);
  const nopush =
    options["nopush"] === null || options["nopush"] === undefined || deleteKey(options, "nopush");
  let crossorigin = deleteKey(options, "crossorigin");
  if (crossorigin === true) crossorigin = "anonymous";
  const integrity = options["integrity"];
  const rel = options["type"] === "module" ? "modulepreload" : "preload";

  const sourcesTags = htmlSafe(
    [...new Set(sources)]
      .map((source) => {
        const href = pathToJavascript.call(this, source as string, pathOptions);
        if (
          rtest(usePreloadLinksHeader) &&
          !rtest(options["defer"]) &&
          isPresent(href) &&
          !href.startsWith("data:")
        ) {
          let preloadLink = `<${href}>; rel=${rel}; as=script`;
          if (crossorigin !== null && crossorigin !== undefined) {
            preloadLink += `; crossorigin=${rbObjAsString(crossorigin)}`;
          }
          if (integrity !== null && integrity !== undefined) {
            preloadLink += `; integrity=${rbObjAsString(integrity)}`;
          }
          if (options["nonce"] === true) {
            preloadLink += `; nonce=${String(this.contentSecurityPolicyNonce?.() ?? "")}`;
          }
          if (rtest(nopush)) preloadLink += "; nopush";
          preloadLinks.push(preloadLink);
        }
        const tagOptions: Record<string, unknown> = {
          src: href,
          crossorigin,
          ...options,
        };
        if (
          tagOptions["nonce"] === true ||
          (!("nonce" in tagOptions) && rtest(autoIncludeNonceForScripts))
        ) {
          tagOptions["nonce"] = this.contentSecurityPolicyNonce?.() ?? null;
        } else if (tagOptions["nonce"] === false) {
          delete tagOptions["nonce"];
        }
        return rbObjAsString(contentTag.call(this, "script", "", tagOptions));
      })
      .join("\n"),
  );

  if (rtest(usePreloadLinksHeader)) {
    sendPreloadLinksHeader.call(this, preloadLinks);
  }

  return sourcesTags;
}

export function stylesheetLinkTag(
  this: AssetTagHelperHost,
  ...sources: [...sources: unknown[], options: StylesheetLinkTagOptions]
): SafeBuffer;
export function stylesheetLinkTag(this: AssetTagHelperHost, ...sources: unknown[]): SafeBuffer;
export function stylesheetLinkTag(this: AssetTagHelperHost, ...sources: unknown[]): SafeBuffer {
  const options = stringifyKeys(extractOptionsBang(sources));
  const pathOptions = extractBang(options, [
    "protocol",
    "extname",
    "host",
    "skipPipeline",
  ]) as AssetPathOptions;
  const usePreloadLinksHeader =
    options["preloadLinksHeader"] === null || options["preloadLinksHeader"] === undefined
      ? preloadLinksHeader
      : deleteKey(options, "preloadLinksHeader");
  const preloadLinks: string[] = [];
  let crossorigin = deleteKey(options, "crossorigin");
  if (crossorigin === true) crossorigin = "anonymous";
  const nopush =
    options["nopush"] === null || options["nopush"] === undefined || deleteKey(options, "nopush");
  const integrity = options["integrity"];

  const sourcesTags = htmlSafe(
    [...new Set(sources)]
      .map((source) => {
        const href = pathToStylesheet.call(this, source as string, pathOptions);
        if (rtest(usePreloadLinksHeader) && isPresent(href) && !href.startsWith("data:")) {
          let preloadLink = `<${href}>; rel=preload; as=style`;
          if (crossorigin !== null && crossorigin !== undefined) {
            preloadLink += `; crossorigin=${rbObjAsString(crossorigin)}`;
          }
          if (integrity !== null && integrity !== undefined) {
            preloadLink += `; integrity=${rbObjAsString(integrity)}`;
          }
          if (options["nonce"] === true) {
            preloadLink += `; nonce=${String(this.contentSecurityPolicyNonce?.() ?? "")}`;
          }
          if (rtest(nopush)) preloadLink += "; nopush";
          preloadLinks.push(preloadLink);
        }
        const tagOptions: Record<string, unknown> = {
          rel: "stylesheet",
          crossorigin,
          href,
          ...options,
        };
        if (
          tagOptions["nonce"] === true ||
          (!("nonce" in tagOptions) &&
            rtest(autoIncludeNonceForStyles) &&
            rbObjRespondTo(this, "contentSecurityPolicyNonce"))
        ) {
          tagOptions["nonce"] = this.contentSecurityPolicyNonce?.() ?? null;
        } else if (tagOptions["nonce"] === false) {
          delete tagOptions["nonce"];
        }

        if (rtest(applyStylesheetMediaDefault) && isBlank(tagOptions["media"])) {
          tagOptions["media"] = "screen";
        }

        return rbObjAsString(tag.call(this, "link", tagOptions));
      })
      .join("\n"),
  );

  if (rtest(usePreloadLinksHeader)) {
    sendPreloadLinksHeader.call(this, preloadLinks);
  }

  return sourcesTags;
}

export function autoDiscoveryLinkTag(
  this: AssetTagHelperHost,
  type: string | null = ":rss",
  urlOptions: string | UrlForHashOptions = {},
  tagOptions: AutoDiscoveryLinkTagOptions = {},
): SafeBuffer {
  if (!(type === ":rss" || type === ":atom" || type === ":json") && isBlank(tagOptions["type"])) {
    throw new ArgumentError(
      `You should pass :type tag_option key explicitly, because you have passed ${type == null ? "" : symbolToS(stringToSym(type))} type other than :rss, :atom, or :json.`,
    );
  }

  return tag.call(this, "link", {
    rel: rtest(tagOptions["rel"]) ? tagOptions["rel"] : "alternate",
    type: rtest(tagOptions["type"])
      ? tagOptions["type"]
      : (Template.Types.get(type)?.toString() ?? ""),
    title: rtest(tagOptions["title"])
      ? tagOptions["title"]
      : (type == null ? "" : symbolToS(stringToSym(type))).toUpperCase(),
    href: isPlainObject(urlOptions) ? this.urlFor({ ...urlOptions, onlyPath: false }) : urlOptions,
  }) as SafeBuffer;
}

export function faviconLinkTag(
  this: AssetTagHelperHost,
  source: string = "favicon.ico",
  options: FaviconLinkTagOptions = {},
): SafeBuffer {
  return tag.call(this, "link", {
    rel: "icon",
    type: "image/x-icon",
    href: pathToImage.call(this, source, {
      skipPipeline: deleteKey(options, "skipPipeline") as boolean | undefined,
    }),
    ...options,
  }) as SafeBuffer;
}

export function preloadLinkTag(
  this: AssetTagHelperHost,
  source: string,
  options: PreloadLinkTagOptions = {},
): SafeBuffer {
  const href = pathToAsset.call(this, source, {
    skipPipeline: deleteKey(options, "skipPipeline") as boolean | undefined,
  });
  const extname = File.extname(source).toLowerCase().replaceAll(".", "");
  const type = deleteKey(options, "type") as string | false | null | undefined;
  const mimeType = rtest(type) ? type : Template.Types.get(extname)?.toString();
  const as = deleteKey(options, "as") as string | false | null | undefined;
  const asType = rtest(as) ? as : resolveLinkAs.call(this, extname, mimeType);
  let crossorigin = deleteKey(options, "crossorigin");
  if (crossorigin === true || (isBlank(crossorigin) && asType === "font")) {
    crossorigin = "anonymous";
  }
  const integrity = options["integrity"];
  const fetchpriority = deleteKey(options, "fetchpriority");
  const nopush = deleteKey(options, "nopush") ?? false;
  const rel = mimeType === "module" ? "modulepreload" : "preload";
  const addNonce =
    rtest(this.contentSecurityPolicyNonce?.()) &&
    rbObjRespondTo(this, "request") &&
    rtest(this.request?.contentSecurityPolicyNonceDirectives?.includes(`${asType}-src`));

  if (addNonce) {
    options["nonce"] = this.contentSecurityPolicyNonce?.();
  }

  const linkTag = (tag.call(this) as TagBuilder & { link(options: object): SafeBuffer }).link({
    rel,
    href,
    as: asType,
    type: mimeType,
    crossorigin,
    fetchpriority,
    ...options,
  });

  let preloadLink = `<${href}>; rel=${rel}; as=${asType ?? ""}`;
  if (mimeType != null) preloadLink += `; type=${mimeType}`;
  if (rtest(crossorigin)) {
    preloadLink += `; crossorigin=${rbObjAsString(crossorigin)}`;
  }
  if (rtest(fetchpriority)) preloadLink += `; fetchpriority=${rbObjAsString(fetchpriority)}`;
  if (rtest(integrity)) preloadLink += `; integrity=${rbObjAsString(integrity)}`;
  if (addNonce) preloadLink += `; nonce=${String(this.contentSecurityPolicyNonce?.())}`;
  if (rtest(nopush)) preloadLink += "; nopush";

  sendPreloadLinksHeader.call(this, [preloadLink]);

  return linkTag;
}

export function imageTag(
  this: AssetTagHelperHost,
  source: unknown,
  options: ImageTagOptions = {},
): SafeBuffer {
  options = { ...options };
  checkForImageTagErrors.call(this, options);
  const skipPipeline = deleteKey(options, "skipPipeline") as boolean | undefined;

  options["src"] = resolveAssetSource.call(this, "image", source, skipPipeline);

  const srcset = options["srcset"];
  if (srcset != null && srcset !== false && typeof srcset !== "string") {
    options["srcset"] = (
      Array.isArray(srcset) ? srcset : Object.entries(srcset as Record<string, unknown>)
    )
      .map(([srcPath, size]: [string, unknown]) => {
        srcPath = pathToImage.call(this, srcPath, { skipPipeline });
        return `${srcPath} ${rbObjAsString(size)}`;
      })
      .join(", ");
  }

  if (options["size"] != null && options["size"] !== false) {
    const dimensions = extractDimensions.call(this, deleteKey(options, "size"));
    options["width"] = dimensions?.[0];
    options["height"] = dimensions?.[1];
  }

  if (imageLoading != null && (options["loading"] == null || options["loading"] === false)) {
    options["loading"] = imageLoading;
  }
  if (imageDecoding != null && (options["decoding"] == null || options["decoding"] === false)) {
    options["decoding"] = imageDecoding;
  }

  return tag.call(this, "img", options) as SafeBuffer;
}

export function pictureTag(
  this: AssetTagHelperHost & CaptureHelperHost,
  ...sources: [...sources: unknown[], options: PictureTagOptions]
): Promise<SafeBuffer>;
export function pictureTag(
  this: AssetTagHelperHost & CaptureHelperHost,
  ...sources: [...sources: unknown[], options: PictureTagOptions, block: () => unknown]
): Promise<SafeBuffer>;
export function pictureTag(
  this: AssetTagHelperHost & CaptureHelperHost,
  ...sources: [...unknown[], () => unknown] | unknown[]
): Promise<SafeBuffer>;
export async function pictureTag(
  this: AssetTagHelperHost & CaptureHelperHost,
  ...sources: [...unknown[], () => unknown] | unknown[]
): Promise<SafeBuffer> {
  const block =
    typeof sources[sources.length - 1] === "function"
      ? (sources.pop() as () => unknown)
      : undefined;
  sources = sources.flat(Infinity);
  const options = { ...extractOptionsBang(sources) };
  const image = deleteKey(options, "image");
  const imageOptions = (image != null && image !== false ? image : {}) as Record<string, unknown>;
  const skipPipeline = deleteKey(options, "skipPipeline") as boolean | undefined;

  return await this.contentTag("picture", options, null, undefined, async () => {
    if (isPresent(block)) {
      return htmlSafe((await capture.call(this, block!))!.toString());
    } else if (sources.length <= 1) {
      return imageTag.call(this, sources[sources.length - 1], imageOptions);
    } else {
      const sourceTags: unknown[] = sources.map((source) =>
        tag.call(this, "source", {
          srcset: resolveAssetSource.call(this, "image", source, skipPipeline),
          type: Template.Types.get(File.extname(source as string).slice(1))?.toString(),
        }),
      );
      sourceTags.push(imageTag.call(this, sources[sources.length - 1], imageOptions));
      return safeJoin(sourceTags);
    }
  });
}

export function videoTag(
  this: AssetTagHelperHost,
  ...sources: [...sources: unknown[], options: VideoTagOptions]
): SafeBuffer | Promise<SafeBuffer>;
export function videoTag(
  this: AssetTagHelperHost,
  ...sources: unknown[]
): SafeBuffer | Promise<SafeBuffer>;
export function videoTag(
  this: AssetTagHelperHost,
  ...sources: unknown[]
): SafeBuffer | Promise<SafeBuffer> {
  const options = { ...extractOptionsBang(sources) };
  const publicPosterFolder = deleteKey(options, "posterSkipPipeline") as boolean | undefined;
  sources.push(options);
  return multipleSourcesTagBuilder.call(this, "video", sources, (tagOptions) => {
    if (tagOptions["poster"] != null && tagOptions["poster"] !== false) {
      tagOptions["poster"] = pathToImage.call(this, tagOptions["poster"] as string, {
        skipPipeline: publicPosterFolder,
      });
    }
    if (tagOptions["size"] != null && tagOptions["size"] !== false) {
      const dimensions = extractDimensions.call(this, deleteKey(tagOptions, "size"));
      tagOptions["width"] = dimensions?.[0];
      tagOptions["height"] = dimensions?.[1];
    }
  });
}

export function audioTag(
  this: AssetTagHelperHost,
  ...sources: [...sources: unknown[], options: AudioTagOptions]
): SafeBuffer | Promise<SafeBuffer>;
export function audioTag(
  this: AssetTagHelperHost,
  ...sources: unknown[]
): SafeBuffer | Promise<SafeBuffer>;
export function audioTag(
  this: AssetTagHelperHost,
  ...sources: unknown[]
): SafeBuffer | Promise<SafeBuffer> {
  return multipleSourcesTagBuilder.call(this, "audio", sources);
}

/** @internal */
export function multipleSourcesTagBuilder(
  this: AssetTagHelperHost,
  type: string,
  sources: unknown[],
  block?: (options: Record<string, unknown>) => void,
): SafeBuffer | Promise<SafeBuffer> {
  const options = { ...extractOptionsBang(sources) };
  const skipPipeline = deleteKey(options, "skipPipeline") as boolean | undefined;
  sources = sources.flat(Infinity);

  if (block) block(options);

  if (sources.length > 1) {
    return this.contentTag(type, options, null, undefined, () =>
      safeJoin(
        sources.map((source) =>
          tag.call(this, "source", {
            src: resolveAssetSource.call(this, type, source, skipPipeline),
          }),
        ),
      ),
    );
  } else {
    options["src"] = resolveAssetSource.call(this, type, sources[0], skipPipeline);
    return contentTag.call(this, type, null, options);
  }
}

/** @internal */
export function resolveAssetSource(
  this: AssetTagHelperHost,
  assetType: string,
  source: unknown,
  skipPipeline: boolean | undefined,
): string {
  try {
    if (typeof source === "string") {
      return pathToAsset.call(this, source, { type: assetType, skipPipeline });
    } else {
      if (typeof this.polymorphicUrl !== "function") {
        throw new NoMethodError(`undefined method 'polymorphic_url'`);
      }
      return this.polymorphicUrl(source);
    }
  } catch (e) {
    if (e instanceof NoMethodError) {
      throw new ArgumentError(`Can't resolve ${assetType} into URL: ${e.message}`);
    }
    throw e;
  }
}

/** @internal */
export function extractDimensions(this: AssetTagHelperHost, size: unknown): string[] | undefined {
  size = rbObjAsString(size);
  if (/^\d+(?:\.\d+)?x\d+(?:\.\d+)?$/.test(size as string)) {
    return (size as string).split("x");
  } else if (/^\d+(?:\.\d+)?$/.test(size as string)) {
    return [size as string, size as string];
  }
  return undefined;
}

/** @internal */
export function checkForImageTagErrors(
  this: AssetTagHelperHost,
  options: Record<string, unknown>,
): void {
  if (
    options["size"] != null &&
    options["size"] !== false &&
    ((options["height"] != null && options["height"] !== false) ||
      (options["width"] != null && options["width"] !== false))
  ) {
    throw new ArgumentError("Cannot pass a :size option with a :height or :width option");
  }
}

/** @internal */
export function resolveLinkAs(
  this: AssetTagHelperHost,
  extname: string,
  mimeType: string | null | undefined,
): string | null {
  switch (extname) {
    case "js":
      return "script";
    case "css":
      return "style";
    case "vtt":
      return "track";
    default:
      return presenceIn(rbObjAsString(mimeType).split("/")[0], ["audio", "video", "font", "image"]);
  }
}

/** @internal */
export function sendPreloadLinksHeader(
  this: PreloadHeaderHost,
  preloadLinks: string[],
  maxHeaderSize: number = MAX_HEADER_SIZE,
): void {
  if (preloadLinks.length === 0) return;
  const responsePresent = rbObjRespondTo(this, "response") && this.response;
  if (rtest(responsePresent) && responsePresent.isSending) return;

  if (this.request) {
    this.request.sendEarlyHints({ link: preloadLinks.join(",") });
  }

  if (responsePresent) {
    let header = rbObjAsString(responsePresent.headers.get("link"));
    for (const link of preloadLinks) {
      if (byteSize(header) + byteSize(link) > maxHeaderSize) break;

      if (header === "") {
        header += link;
      } else {
        header += `,${link}`;
      }
    }

    responsePresent.headers.set("link", header);
  }
}

function byteSize(value: string): number {
  return new TextEncoder().encode(value).length;
}

function extractBang(hash: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const extracted: Record<string, unknown> = {};
  for (const key of keys) {
    if (key in hash) {
      extracted[key] = hash[key];
      delete hash[key];
    }
  }
  return extracted;
}

function deleteKey(hash: Record<string, unknown>, key: string): unknown {
  const value = hash[key];
  delete hash[key];
  return value;
}

export const AssetTagHelper = defineModule({
  javascriptIncludeTag,
  stylesheetLinkTag,
  autoDiscoveryLinkTag,
  faviconLinkTag,
  preloadLinkTag,
  imageTag,
  pictureTag,
  videoTag,
  audioTag,
  multipleSourcesTagBuilder,
  resolveAssetSource,
  extractDimensions,
  checkForImageTagErrors,
  resolveLinkAs,
  sendPreloadLinksHeader,
});

include(AssetTagHelper, AssetUrlHelper);
include(AssetTagHelper, TagHelper);
