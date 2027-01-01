import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { SafeBuffer, htmlSafe, isHtmlSafe, isPlainObject } from "@blazetrails/activesupport";

import { capture } from "./capture-helper.js";
import { cdataSection, contentTag, type HtmlAttributes, type TagHelperHost } from "./tag-helper.js";

export const JS_ESCAPE_MAP: Record<string, string> = {
  "\\": "\\\\",
  "</": "<\\/",
  "\r\n": "\\n",
  "\n": "\\n",
  "\r": "\\n",
  '"': '\\"',
  "'": "\\'",
  "`": "\\`",
  $: "\\$",
  "\u2028": "&#x2028;",
  "\u2029": "&#x2029;",
};

const JS_ESCAPE_PATTERN = /(\\|<\/|\r\n|\u2028|\u2029|[\n\r"']|[`]|[$])/g;

export function escapeJavascript(javascript: unknown): string | SafeBuffer {
  const str = rbObjAsString(javascript);
  let result: string;
  if (str === "") {
    result = "";
  } else {
    result = str.replace(JS_ESCAPE_PATTERN, (match) => JS_ESCAPE_MAP[match]);
  }
  return isHtmlSafe(javascript) ? htmlSafe(result) : result;
}

export const j = escapeJavascript;

/** @internal */
export function javascriptCdataSection(content: unknown): SafeBuffer {
  return htmlSafe(`\n//${cdataSection(`\n${rbObjAsString(content)}\n//`).toString()}\n`);
}

export let autoIncludeNonce: boolean | null = null;

export function setAutoIncludeNonce(value: boolean | null): void {
  autoIncludeNonce = value;
}

export type JavascriptTagOptions = { nonce?: string | boolean | null } & HtmlAttributes;

export async function javascriptTag(
  this: TagHelperHost & { contentSecurityPolicyNonce(): string | null },
  contentOrOptionsWithBlock: unknown = null,
  htmlOptions: JavascriptTagOptions = {},
  block?: () => unknown,
): Promise<SafeBuffer> {
  let content: unknown;
  if (block) {
    if (isPlainObject(contentOrOptionsWithBlock)) {
      htmlOptions = contentOrOptionsWithBlock;
    }
    content = await capture.call(this, block);
  } else {
    content = contentOrOptionsWithBlock;
  }

  if (htmlOptions.nonce === true || (!("nonce" in htmlOptions) && rtest(autoIncludeNonce))) {
    htmlOptions.nonce = this.contentSecurityPolicyNonce();
  } else if (htmlOptions.nonce === false) {
    delete htmlOptions.nonce;
  }

  return contentTag.call(this, "script", javascriptCdataSection(content), htmlOptions);
}

export const JavaScriptHelper = defineModule({
  escapeJavascript,
  j,
  javascriptCdataSection,
  javascriptTag,
});
