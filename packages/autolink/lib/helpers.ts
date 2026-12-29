import { htmlSafe, isBlank, stringifyKeys, type SafeBuffer } from "@blazetrails/activesupport";
import type {} from "@blazetrails/actionview";
import { TextHelper } from "@blazetrails/actionview/helpers/text-helper";
import { sanitize } from "@blazetrails/actionview/helpers/sanitize-helper";
import { contentTag, type TagHelperHost } from "@blazetrails/actionview/helpers/tag-helper";
import { mailTo } from "@blazetrails/actionview/helpers/url-helper";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

export interface AutoLinkOptions {
  link?: "all" | "email-addresses" | "urls" | null;
  html?: Record<string, unknown> | null;
  sanitize?: boolean | null;
  sanitizeOptions?: Record<string, unknown> | null;
}

type LinkBlock = (text: string) => unknown;

type View = TagHelperHost & ThisParameterType<typeof sanitize> & ThisParameterType<typeof mailTo>;

export function autoLink(
  this: View,
  text: string | SafeBuffer | null | undefined,
  options?: AutoLinkOptions,
  block?: LinkBlock,
): SafeBuffer | string | null;
export function autoLink(
  this: View,
  text: string | SafeBuffer | null | undefined,
  link?: AutoLinkOptions["link"],
  htmlOptions?: Record<string, unknown> | null,
  block?: LinkBlock,
): SafeBuffer | string | null;
export function autoLink(
  this: View,
  text: string | SafeBuffer | null | undefined,
  ...args: unknown[]
): SafeBuffer | string | null {
  if (isBlank(text)) return htmlSafe("");

  const block = typeof args.at(-1) === "function" ? (args.pop() as LinkBlock) : undefined;
  const last = args.at(-1);
  const options: AutoLinkOptions =
    args.length === 2
      ? {}
      : last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as AutoLinkOptions)
        : {};
  if (args.length > 0) {
    options.link =
      args[0] != null && args[0] !== false ? (args[0] as AutoLinkOptions["link"]) : "all";
    options.html = args[1] != null && args[1] !== false ? (args[1] as Record<string, unknown>) : {};
  }
  if (!("link" in options)) options.link = "all";
  if (!("html" in options)) options.html = {};
  const sanitize = options.sanitize !== false;
  const sanitizeOptions = options.sanitizeOptions ?? {};
  text = String(conditionalSanitize.call(this, text, sanitize, sanitizeOptions));
  switch (options.link!.toString()) {
    case "all":
      return conditionalHtmlSafe(
        autoLinkEmailAddresses.call(
          this,
          autoLinkUrls.call(this, text, options.html!, options, block),
          options.html!,
          undefined,
          block,
        ),
        sanitize,
      );
    case "email-addresses":
      return conditionalHtmlSafe(
        autoLinkEmailAddresses.call(this, text, options.html!, undefined, block),
        sanitize,
      );
    case "urls":
      return conditionalHtmlSafe(
        autoLinkUrls.call(this, text, options.html!, options, block),
        sanitize,
      );
  }
  return null;
}

const AUTO_LINK_RE =
  /(?:((?:ed2k|ftp|http|https|irc|mailto|news|gopher|nntp|telnet|webcal|xmpp|callto|feed|svn|urn|aim|rsync|tag|ssh|sftp|rtsp|afs|file):)\/\/|www\.\w)[^ \t\r\n\f\v<\u00A0"]+/gi;

const AUTO_LINK_CRE = [/<[^>]+$/m, /^[^>]*>/m, /<a\b.*?>/i, /<\/a>/i];

const AUTO_EMAIL_LOCAL_RE = /[\w.!#$%&'*/=?^`{|}~+-]/;
const AUTO_EMAIL_RE = new RegExp(
  `(?<!${AUTO_EMAIL_LOCAL_RE.source})[\\w.!#$%+-]\\.?${AUTO_EMAIL_LOCAL_RE.source}*@[\\w-]+(?:\\.[\\w-]+)+`,
  "g",
);

const BRACKETS: Readonly<Record<string, string>> = { "]": "[", ")": "(", "}": "{" };

const WORD_PATTERN = "\\p{Alphabetic}\\p{M}\\p{Nd}\\p{Pc}";

/** @internal */
function autoLinkUrls(
  this: View,
  text: string,
  htmlOptions: Record<string, unknown> = {},
  options: AutoLinkOptions = {},
  block?: LinkBlock,
): string {
  const linkAttributes = stringifyKeys(htmlOptions);
  return text.replace(
    AUTO_LINK_RE,
    (match: string, scheme: string | undefined, offset: number, string: string) => {
      let href = match;
      const punctuation: string[] = [];
      let trailingGt = "";

      if (isAutoLinked(string.slice(0, offset), string.slice(offset + match.length))) {
        return href;
      } else {
        const trailing = new RegExp(`[^${WORD_PATTERN}/\\-=;]$`, "u");
        let m: RegExpMatchArray | null;
        while ((m = href.match(trailing))) {
          href = href.slice(0, -m[0].length);
          punctuation.push(m[0]);
          const opening = BRACKETS[punctuation.at(-1)!];
          if (opening && href.split(opening).length > href.split(punctuation.at(-1)!).length) {
            href += punctuation.pop();
            break;
          }
        }

        if (href.endsWith("&gt;")) {
          href = href.slice(0, -4);
          trailingGt = "&gt;";
        }

        let linkText: unknown = block ? block(href) : href;
        if (scheme == null) href = "http://" + href;

        if (options.sanitize !== false) {
          linkText = sanitize.call(this, linkText as string);
          href = String(sanitize.call(this, href));
        }
        return contentTag
          .call(this, "a", linkText, { ...linkAttributes, href }, !!options.sanitize)
          .plus(punctuation.reverse().join(""))
          .plus(htmlSafe(trailingGt))
          .toString();
      }
    },
  );
}

/** @internal */
function autoLinkEmailAddresses(
  this: View,
  text: string,
  htmlOptions: Record<string, unknown> = {},
  options: AutoLinkOptions = {},
  block?: LinkBlock,
): string {
  return text.replace(AUTO_EMAIL_RE, (match: string, offset: number, string: string) => {
    let text: string = match;

    if (isAutoLinked(string.slice(0, offset), string.slice(offset + match.length))) {
      return htmlSafe(text).toString();
    } else {
      let displayText: unknown = block ? block(text) : text;

      if (options.sanitize !== false) {
        text = String(sanitize.call(this, text));
        if (text !== String(displayText)) displayText = sanitize.call(this, displayText as string);
      }
      return String(mailTo.call(this, text, displayText, htmlOptions));
    }
  });
}

/** @internal */
function isAutoLinked(left: string, right: string): boolean {
  if (AUTO_LINK_CRE[0].test(left) && AUTO_LINK_CRE[1].test(right)) return true;
  const sticky = new RegExp(AUTO_LINK_CRE[2].source, "iy");
  for (let i = left.length; i >= 0; i--) {
    sticky.lastIndex = i;
    const m = sticky.exec(left);
    if (m) return !AUTO_LINK_CRE[3].test(left.slice(i + m[0].length));
  }
  return false;
}

/** @internal */
function conditionalSanitize(
  this: View,
  target: string | SafeBuffer | null | undefined,
  condition: boolean,
  sanitizeOptions: Record<string, unknown> = {},
): unknown {
  return condition
    ? sanitize.call(this, target == null ? target : String(target), sanitizeOptions)
    : target;
}

/** @internal */
function conditionalHtmlSafe(target: string, condition: boolean): SafeBuffer | string {
  return condition ? htmlSafe(target) : target;
}

rbModDefineMethod(TextHelper, "autoLink", autoLink);
rbModDefineMethod(TextHelper, "autoLinkUrls", autoLinkUrls);
rbModDefineMethod(TextHelper, "autoLinkEmailAddresses", autoLinkEmailAddresses);
rbModDefineMethod(TextHelper, "isAutoLinked", isAutoLinked);
rbModDefineMethod(TextHelper, "conditionalSanitize", conditionalSanitize);
rbModDefineMethod(TextHelper, "conditionalHtmlSafe", conditionalHtmlSafe);

declare module "@blazetrails/actionview" {
  interface Base {
    autoLink(
      text: string | SafeBuffer | null | undefined,
      options?: AutoLinkOptions,
      block?: LinkBlock,
    ): SafeBuffer | string | null;
    autoLink(
      text: string | SafeBuffer | null | undefined,
      link?: AutoLinkOptions["link"],
      htmlOptions?: Record<string, unknown> | null,
      block?: LinkBlock,
    ): SafeBuffer | string | null;
  }
}
