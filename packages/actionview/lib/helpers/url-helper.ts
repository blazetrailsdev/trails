import {
  Concern,
  SafeBuffer,
  dasherize,
  extend,
  htmlEscape,
  htmlSafe,
  isBlank,
  isPlainObject,
  presence,
  stringifyKeys,
  toParam,
  underscore,
  urlEncode,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { InvalidURIError, RFC2396_PARSER, URI } from "@blazetrails/ruby-compat/uri";
import { include } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { hashDelete, Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";

import { ActionView } from "../namespaces.js";
import { RoutingUrlFor, type UrlForOptions } from "../routing-url-for.js";
import { capture, type CaptureHelperHost } from "./capture-helper.js";
import {
  ContentExfiltrationPreventionHelper,
  preventContentExfiltration,
} from "./content-exfiltration-prevention-helper.js";
import {
  TagHelper,
  contentTag,
  tag,
  type HtmlAttributes,
  type TagHelperHost,
} from "./tag-helper.js";

export interface UrlHelperHost {
  controller: unknown;
  request?: unknown;
  _backUrl(): string;
  _filteredReferrer(): string | null;
  isProtectAgainstForgery?(): boolean;
  formAuthenticityToken?(options: {
    formOptions: Record<string, unknown>;
  }): string | Promise<string>;
  requestForgeryProtectionToken?: unknown;
}

interface UrlHelperController {
  request: { env: Record<string, unknown> };
}

interface UrlHelperRequest {
  isGet(): boolean;
  isHead(): boolean;
  readonly methodSymbol: string | undefined;
  readonly fullpath: string;
  readonly path: string;
  readonly protocol: string;
  hostWithPort(): string;
}

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete" | (string & {});

export type UrlForTarget = UrlForOptions | symbol | false;

export type LinkToOptions = {
  method?: HttpMethod | null;
  remote?: boolean | null;
} & HtmlAttributes;

export type ButtonToOptions = {
  method?: HttpMethod | null;
  remote?: boolean | null;
  params?: unknown;
  authenticityToken?: string | boolean | null;
  form?: HtmlAttributes | null;
  formClass?: unknown;
} & HtmlAttributes;

export type MailToOptions = {
  cc?: unknown;
  bcc?: unknown;
  body?: unknown;
  subject?: unknown;
  replyTo?: unknown;
} & HtmlAttributes;

export type SmsToOptions = {
  countryCode?: unknown;
  body?: unknown;
} & HtmlAttributes;

export type PhoneToOptions = {
  countryCode?: unknown;
} & HtmlAttributes;

type HtmlOptions = Record<string, unknown>;
type UrlForHost = UrlHelperHost &
  CaptureHelperHost & { urlFor(options: unknown): string; contentTag: typeof contentTag };
type Block = (...args: unknown[]) => unknown;

export const BUTTON_TAG_METHOD_VERBS = ["patch", "put", "delete"];

export const ClassMethods = {
  _urlForModules(): typeof RoutingUrlFor {
    return RoutingUrlFor;
  },
};

export let buttonToGeneratesButtonTag: boolean = false;

export function setButtonToGeneratesButtonTag(value: boolean): void {
  buttonToGeneratesButtonTag = value;
}

export function urlFor(this: UrlHelperHost, options: UrlForTarget = null): string {
  if (typeof options === "string") {
    return options;
  } else if (options === Symbol.for("back")) {
    return this._backUrl();
  } else {
    throw new ArgumentError(
      "arguments passed to url_for can't be handled. Please require " +
        "routes or provide your own implementation",
    );
  }
}

/** @internal */
export function _backUrl(this: UrlHelperHost): string {
  return this._filteredReferrer() ?? "javascript:history.back()";
}

/** @internal */
export function _filteredReferrer(this: UrlHelperHost): string | null {
  try {
    if (rbObjRespondTo(this.controller, "request")) {
      const referrer = (this.controller as UrlHelperController).request.env["HTTP_REFERER"] as
        string | null | undefined;
      if (referrer != null && URI.parse(referrer).scheme !== "javascript") {
        return referrer;
      }
    }
  } catch (e) {
    if (!(e instanceof InvalidURIError)) throw e;
  }
  return null;
}

export function linkTo(
  this: UrlForHost,
  name: UrlForTarget,
  options: LinkToOptions | null | undefined,
  htmlOptions: null | undefined,
  block: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function linkTo(
  this: UrlForHost,
  name?: unknown,
  options?: UrlForTarget,
  htmlOptions?: LinkToOptions | null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function linkTo(
  this: UrlForHost,
  name: unknown = null,
  options: unknown = null,
  htmlOptions: HtmlOptions | null = null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer> {
  if (block) [htmlOptions, options, name] = [options as HtmlOptions | null, name, block];
  if (!rtest(options)) options = {};

  htmlOptions = convertOptionsToDataAttributes.call(this, options, htmlOptions);

  const url = urlTarget.call(this, name, options);
  if (!rtest(htmlOptions["href"])) htmlOptions["href"] = url;

  return this.contentTag("a", rtest(name) ? name : url, htmlOptions, undefined, block);
}

export function buttonTo(
  this: UrlForHost,
  name: UrlForTarget,
  options: ButtonToOptions | null | undefined,
  htmlOptions: null | undefined,
  block: Block,
): Promise<SafeBuffer>;
export function buttonTo(
  this: UrlForHost,
  name?: unknown,
  options?: UrlForTarget,
  htmlOptions?: ButtonToOptions | null,
  block?: Block,
): Promise<SafeBuffer>;
export async function buttonTo(
  this: UrlForHost,
  name: unknown = null,
  options: unknown = null,
  htmlOptions: HtmlOptions | null = null,
  block?: Block,
): Promise<SafeBuffer> {
  if (block) [htmlOptions, options] = [options as HtmlOptions | null, name];
  if (!rtest(htmlOptions)) htmlOptions = {};
  htmlOptions = stringifyKeys(htmlOptions);

  const url = options === false ? null : this.urlFor(options);

  const remote = hashDelete(htmlOptions, "remote");
  const params = hashDelete(htmlOptions, "params");

  const authenticityToken = hashDelete(htmlOptions, "authenticityToken");

  const methodOption = presence(hashDelete(htmlOptions, "method"));
  const method = rbObjAsString(rtest(methodOption) ? methodOption : methodForOptions(options));
  const methodTagValue = BUTTON_TAG_METHOD_VERBS.includes(method)
    ? methodTag.call(this, method)
    : htmlSafe("");

  const formMethod = method === "get" ? "get" : "post";
  const formOptions = (hashDelete(htmlOptions, "form") as HtmlOptions | undefined) ?? {};
  if (!rtest(formOptions["class"])) {
    const formClass = hashDelete(htmlOptions, "formClass");
    formOptions["class"] = rtest(formClass) ? formClass : "button_to";
  }
  formOptions["method"] = formMethod;
  formOptions["action"] = url;
  if (rtest(remote)) formOptions["data-remote"] = true;

  let requestTokenTag: SafeBuffer | string;
  if (formMethod === "post") {
    const requestMethod = method === "" ? "post" : method;
    requestTokenTag = await tokenTag.call(this, authenticityToken, {
      formOptions: { action: url, method: requestMethod },
    });
  } else {
    requestTokenTag = "";
  }

  htmlOptions = convertOptionsToDataAttributes.call(this, options, htmlOptions);
  htmlOptions["type"] = "submit";

  let button: SafeBuffer;
  if (block) {
    button = await this.contentTag("button", htmlOptions, undefined, undefined, block);
  } else if (buttonToGeneratesButtonTag) {
    button = this.contentTag("button", rtest(name) ? name : url, htmlOptions);
  } else {
    htmlOptions["value"] = rtest(name) ? name : url;
    button = tag.call(this, "input", htmlOptions) as SafeBuffer;
  }

  const innerTags = methodTagValue.safeConcat(button).safeConcat(requestTokenTag);
  if (rtest(params)) {
    for (const param of toFormParams(params)) {
      const options: Record<string, unknown> = {
        type: "hidden",
        name: param.name,
        value: param.value,
      };
      if (!ActionView.Base.removeHiddenFieldAutocomplete) options.autocomplete = "off";
      innerTags.safeConcat(tag.call(this, "input", options));
    }
  }
  const html = this.contentTag("form", innerTags, formOptions);
  return preventContentExfiltration(html);
}

export function linkToUnlessCurrent(
  this: UrlForHost,
  name: unknown,
  options: UrlForTarget = {},
  htmlOptions: LinkToOptions | null = {},
  block?: Block,
): SafeBuffer | null | Promise<SafeBuffer | null> {
  return linkToUnless.call(
    this,
    isCurrentPage.call(this, options),
    name,
    options,
    htmlOptions,
    block,
  );
}

export function linkToUnless(
  this: UrlForHost,
  condition: unknown,
  name: unknown,
  options: UrlForTarget = {},
  htmlOptions: LinkToOptions | null = {},
  block?: Block,
): SafeBuffer | null | Promise<SafeBuffer | null> {
  return linkToIf.call(this, !rtest(condition), name, options, htmlOptions, block);
}

export function linkToIf(
  this: UrlForHost,
  condition: unknown,
  name: unknown,
  options: UrlForTarget = {},
  htmlOptions: LinkToOptions | null = {},
  block?: Block,
): SafeBuffer | null | Promise<SafeBuffer | null> {
  if (rtest(condition)) {
    return linkTo.call(this, name, options, htmlOptions);
  } else {
    if (block) {
      return block.length <= 1
        ? capture.call(this, block, name)
        : capture.call(this, block, name, options, htmlOptions);
    } else {
      return htmlEscape(name);
    }
  }
}

export function mailTo(
  this: UrlForHost,
  emailAddress: unknown,
  name: MailToOptions,
  htmlOptions?: null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function mailTo(
  this: UrlForHost,
  emailAddress: unknown,
  name?: unknown,
  htmlOptions?: MailToOptions | null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function mailTo(
  this: UrlForHost,
  emailAddress: unknown,
  name: unknown = null,
  htmlOptions: MailToOptions | null = {},
  block?: Block,
): SafeBuffer | Promise<SafeBuffer> {
  if (isPlainObject(name)) [htmlOptions, name] = [name, null];
  htmlOptions = stringifyKeys(htmlOptions ?? {});

  const extrasList = ["cc", "bcc", "body", "subject", "replyTo"]
    .map((item) => {
      const option = presence(hashDelete(htmlOptions, item));
      if (option == null) return null;
      return `${dasherize(underscore(item))}=${urlEncode(option)}`;
    })
    .filter((extra) => extra != null);
  const extras = extrasList.length === 0 ? "" : "?" + extrasList.join("&");

  const encodedEmailAddress = urlEncode(emailAddress).replaceAll("%40", "@");
  htmlOptions["href"] = `mailto:${encodedEmailAddress}${extras}`;

  return this.contentTag("a", rtest(name) ? name : emailAddress, htmlOptions, undefined, block);
}

export function isCurrentPage(
  this: UrlForHost,
  options: UrlForTarget = null,
  {
    checkParameters = false,
    method = "get",
    ...optionsAsKwargs
  }: { checkParameters?: unknown; method?: unknown; [key: string]: unknown } = {},
): boolean {
  const request = this.request as UrlHelperRequest | null | undefined;
  if (request == null) {
    throw new RuntimeError(
      "You cannot use helpers that need to determine the current " +
        "page unless your view context provides a Request object " +
        "in a #request method",
    );
  }

  if (isPlainObject(options)) {
    if (Object.hasOwn(options, "checkParameters")) {
      checkParameters = options.checkParameters;
      delete options.checkParameters;
    }
    if (Object.hasOwn(options, "method")) {
      method = options.method;
      delete options.method;
    }
  } else {
    if (options == null || options === false) options = optionsAsKwargs;
  }

  let methodMatches: boolean;
  if (method === "get") {
    methodMatches = request.isGet() || request.isHead();
  } else if (Array.isArray(method)) {
    methodMatches =
      method.includes(request.methodSymbol) || (method.includes("get") && request.isHead());
  } else {
    methodMatches = method === request.methodSymbol;
  }
  if (!methodMatches) return false;

  let urlString = RFC2396_PARSER.unescape(this.urlFor(options));

  let requestUri =
    urlString.includes("?") || rtest(checkParameters) ? request.fullpath : request.path;
  requestUri = RFC2396_PARSER.unescape(requestUri);

  if (/^\w+:\/\//.test(urlString)) {
    requestUri = `${request.protocol}${request.hostWithPort()}${requestUri}`;
  }

  urlString = removeTrailingSlashBang(urlString);
  requestUri = removeTrailingSlashBang(requestUri);

  return urlString === requestUri;
}

export function smsTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name: SmsToOptions,
  htmlOptions?: null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function smsTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name?: unknown,
  htmlOptions?: SmsToOptions | null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function smsTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name: unknown = null,
  htmlOptions: SmsToOptions | null = {},
  block?: Block,
): SafeBuffer | Promise<SafeBuffer> {
  if (isPlainObject(name)) [htmlOptions, name] = [name, null];
  htmlOptions = stringifyKeys(htmlOptions ?? {});

  let countryCode: unknown = presence(hashDelete(htmlOptions, "countryCode"));
  countryCode = countryCode != null ? `+${urlEncode(countryCode)}` : "";

  let body: unknown = presence(hashDelete(htmlOptions, "body"));
  body = body != null ? `?&body=${urlEncode(body)}` : "";

  const encodedPhoneNumber = urlEncode(phoneNumber);
  htmlOptions["href"] = `sms:${countryCode}${encodedPhoneNumber};${body}`;

  return this.contentTag("a", rtest(name) ? name : phoneNumber, htmlOptions, undefined, block);
}

export function phoneTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name: PhoneToOptions,
  htmlOptions?: null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function phoneTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name?: unknown,
  htmlOptions?: PhoneToOptions | null,
  block?: Block,
): SafeBuffer | Promise<SafeBuffer>;
export function phoneTo(
  this: UrlForHost,
  phoneNumber: unknown,
  name: unknown = null,
  htmlOptions: PhoneToOptions | null = {},
  block?: Block,
): SafeBuffer | Promise<SafeBuffer> {
  if (isPlainObject(name)) [htmlOptions, name] = [name, null];
  htmlOptions = stringifyKeys(htmlOptions ?? {});

  let countryCode: unknown = presence(hashDelete(htmlOptions, "countryCode"));
  countryCode = countryCode == null ? "" : `+${urlEncode(countryCode)}`;

  const encodedPhoneNumber = urlEncode(phoneNumber);
  htmlOptions["href"] = `tel:${countryCode}${encodedPhoneNumber}`;

  return this.contentTag("a", rtest(name) ? name : phoneNumber, htmlOptions, undefined, block);
}

/** @internal */
export function convertOptionsToDataAttributes(
  this: UrlForHost,
  options: unknown,
  htmlOptions: HtmlOptions | null,
): HtmlOptions {
  if (rtest(htmlOptions)) {
    htmlOptions = stringifyKeys(htmlOptions);
    if (isLinkToRemoteOptions(options) || isLinkToRemoteOptions(htmlOptions)) {
      htmlOptions["data-remote"] = "true";
    }

    const method = hashDelete(htmlOptions, "method");

    if (rtest(method)) addMethodToAttributesBang(htmlOptions, method);

    return htmlOptions;
  } else {
    return isLinkToRemoteOptions(options) ? { "data-remote": "true" } : {};
  }
}

/** @internal */
export function urlTarget(this: UrlForHost, name: unknown, options: unknown): string {
  if (
    rbObjRespondTo(name, "modelName") &&
    isPlainObject(options) &&
    Object.keys(options).length === 0
  ) {
    return this.urlFor(name);
  } else {
    return this.urlFor(options);
  }
}

/** @internal */
export function isLinkToRemoteOptions(options: unknown): unknown {
  if (isPlainObject(options)) {
    return hashDelete(options, "remote");
  }
  return null;
}

/** @internal */
export function addMethodToAttributesBang(htmlOptions: HtmlOptions, method: unknown): unknown {
  if (isMethodNotGetMethod(method) && !rbObjAsString(htmlOptions["rel"]).includes("nofollow")) {
    if (isBlank(htmlOptions["rel"])) {
      htmlOptions["rel"] = "nofollow";
    } else {
      htmlOptions["rel"] = `${rbObjAsString(htmlOptions["rel"])} nofollow`;
    }
  }
  return (htmlOptions["data-method"] = method);
}

/** @internal */
export function methodForOptions(options: unknown): string | null {
  if (Array.isArray(options)) {
    return methodForOptions(options.at(-1));
  } else if (rbObjRespondTo(options, "isPersisted")) {
    return (options as { isPersisted(): boolean }).isPersisted() ? "patch" : "post";
  } else if (rbObjRespondTo(options, "toModel")) {
    return methodForOptions((options as { toModel(): unknown }).toModel());
  }
  return null;
}

const STRINGIFIED_COMMON_METHODS: Readonly<Record<string, string>> = Object.freeze({
  get: "get",
  delete: "delete",
  patch: "patch",
  post: "post",
  put: "put",
});

/** @internal */
export function isMethodNotGetMethod(method: unknown): boolean {
  if (!rtest(method)) return false;
  return (
    (STRINGIFIED_COMMON_METHODS[rbObjAsString(method)] ?? rbObjAsString(method).toLowerCase()) !==
    "get"
  );
}

/** @internal */
export async function tokenTag(
  this: UrlHelperHost & TagHelperHost,
  token: unknown = null,
  { formOptions = {} }: { formOptions?: Record<string, unknown> } = {},
): Promise<SafeBuffer | string> {
  if (
    token !== false &&
    rbObjRespondTo(this, "isProtectAgainstForgery") &&
    this.isProtectAgainstForgery!()
  ) {
    token =
      token === true || token == null
        ? await this.formAuthenticityToken!({
            formOptions: { ...formOptions, authenticityToken: token },
          })
        : token;
    const options: Record<string, unknown> = {
      type: "hidden",
      name: rbObjAsString(this.requestForgeryProtectionToken),
      value: token,
    };
    if (!ActionView.Base.removeHiddenFieldAutocomplete) options.autocomplete = "off";
    return tag.call(this, "input", options) as SafeBuffer;
  } else {
    return "";
  }
}

/** @internal */
export function methodTag(this: TagHelperHost, method: unknown): SafeBuffer {
  const options: Record<string, unknown> = {
    type: "hidden",
    name: "_method",
    value: rbObjAsString(method),
  };
  if (!ActionView.Base.removeHiddenFieldAutocomplete) options.autocomplete = "off";
  return tag.call(this, "input", options) as SafeBuffer;
}

/** @internal */
export function toFormParams(
  attribute: unknown,
  namespace: string | null = null,
): { name: string; value: unknown }[] {
  attribute = rbObjRespondTo(attribute, "isPermitted")
    ? (attribute as { toH(): unknown }).toH()
    : attribute;

  const params: { name: string; value: unknown }[] = [];
  if (isPlainObject(attribute) || attribute instanceof Hash) {
    for (const [key, value] of attribute instanceof Hash ? attribute : Object.entries(attribute)) {
      const prefix = rtest(namespace) ? `${namespace}[${rbObjAsString(key)}]` : rbObjAsString(key);
      params.push(...toFormParams(value, prefix));
    }
  } else if (Array.isArray(attribute)) {
    const arrayPrefix = `${namespace ?? ""}[]`;
    for (const value of attribute) {
      params.push(...toFormParams(value, arrayPrefix));
    }
  } else {
    params.push({ name: namespace ?? "", value: toParam(attribute) });
  }

  return params.sort((pair, other) =>
    pair.name < other.name ? -1 : pair.name > other.name ? 1 : 0,
  );
}

/** @internal */
export function removeTrailingSlashBang(urlString: string): string {
  const queryIndex = urlString.indexOf("?");
  const trailingIndex = (queryIndex === -1 ? 0 : queryIndex) - 1;
  const at = trailingIndex < 0 ? urlString.length + trailingIndex : trailingIndex;
  if (urlString[at] === "/") return urlString.slice(0, at) + urlString.slice(at + 1);
  return urlString;
}

export const UrlHelper = {
  ClassMethods,
  urlFor,
  _backUrl,
  _filteredReferrer,
  linkTo,
  buttonTo,
  linkToUnlessCurrent,
  linkToUnless,
  linkToIf,
  mailTo,
  isCurrentPage,
  smsTo,
  phoneTo,
  convertOptionsToDataAttributes,
  urlTarget,
  isLinkToRemoteOptions,
  addMethodToAttributesBang,
  methodForOptions,
  isMethodNotGetMethod,
  tokenTag,
  methodTag,
  toFormParams,
  removeTrailingSlashBang,
};
extend(UrlHelper, Concern);
include(UrlHelper, TagHelper);
include(UrlHelper, ContentExfiltrationPreventionHelper);
