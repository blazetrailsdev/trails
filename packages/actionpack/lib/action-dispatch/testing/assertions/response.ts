import { isPlainObject, isPresent } from "@blazetrails/activesupport";
import {
  assert,
  assertEqual,
  assertMatch,
  assertNoMatch,
  UnexpectedError,
} from "@blazetrails/activesupport/testing/assertions";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import type { Response } from "../../http/response.js";
import { AssertionResponse } from "../assertion-response.js";
import { Redirecting, type RedirectingHost } from "../../../action-controller/metal/redirecting.js";

export interface AssertionResponseHost {
  response: AssertionResponseLike;
  request?: { env?: Record<string, unknown>; protocol?: string; hostWithPort?(): string };
  controller?: unknown;
}

export interface AssertionResponseLike {
  responseCode: number;
  body?: Response["body"];
  location?: string;
  isSuccessful: boolean;
  isNotFound: boolean;
  isRedirection: boolean;
  isServerError: boolean;
  getHeader?: (key: string) => string | undefined;
}

const RESPONSE_PREDICATES = {
  ":success": "isSuccessful",
  ":missing": "isNotFound",
  ":redirect": "isRedirection",
  ":error": "isServerError",
} as const;

export function assertResponse(
  this: AssertionResponseHost,
  type: number | string,
  message?: string | (() => string),
): void {
  message ??= generateResponseMessage.call(this, type);

  if (Object.hasOwn(RESPONSE_PREDICATES, type)) {
    assert(this.response[RESPONSE_PREDICATES[type as keyof typeof RESPONSE_PREDICATES]], message);
  } else {
    assertEqual(new AssertionResponse(type).code, this.response.responseCode, message);
  }
}

export function assertRedirectedTo(
  this: AssertionResponseHost,
  urlOptions: unknown = {},
  options: { status?: number | string } | string = {},
  message?: string,
): true {
  if (!isPlainObject(options)) [options, message] = [{}, options];

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- TS 7 narrows through this cast, which typescript-eslint's TS 6 checker reads as unnecessary
  const status = (options as { status?: number | string }).status ?? ":redirect";
  assertResponse.call(this, status, message);
  if (rbEqq(urlOptions, this.response.location)) return true;

  const redirectIs = normalizeArgumentToRedirection.call(this, this.response.location);
  const redirectExpected = normalizeArgumentToRedirection.call(this, urlOptions);

  message ??= `Expected response to be a redirect to <${redirectExpected}> but was a redirect to <${redirectIs}>`;
  return assert(rbEqq(redirectExpected, redirectIs), message);
}

export function assertInBody(this: AssertionResponseHost, text: string): void {
  assertMatch(new RegExp(regexpEscape(text)), this.response.body as string);
}

export function assertNotInBody(this: AssertionResponseHost, text: string): void {
  assertNoMatch(new RegExp(regexpEscape(text)), this.response.body as string);
}

/** @internal */
export function parameterize(this: AssertionResponseHost, value: unknown): unknown {
  if (value != null && typeof (value as { toParam?: () => unknown }).toParam === "function") {
    return (value as { toParam: () => unknown }).toParam();
  }
  return value;
}

/** @internal */
export function normalizeArgumentToRedirection(
  this: AssertionResponseHost,
  fragment: unknown,
): unknown {
  if (fragment instanceof RegExp) {
    return fragment;
  } else {
    const handle = (this.controller as typeof Redirecting | undefined) || Redirecting;
    return handle._computeRedirectToLocation(this.request as RedirectingHost["request"], fragment);
  }
}

/** @internal */
export function generateResponseMessage(
  this: AssertionResponseHost,
  expected: number | string,
  actual: number = this.response.responseCode,
): () => string {
  return () =>
    `Expected response to be a <${codeWithName(expected)}>, but was a <${codeWithName(actual)}>`
      .concat(locationIfRedirected.call(this))
      .concat(exceptionIfPresent.call(this))
      .concat(responseBodyIfShort.call(this));
}

/** @internal */
export function codeWithName(codeOrName: number | string): string {
  return new AssertionResponse(codeOrName).codeAndName();
}

/** @internal */
export function locationIfRedirected(this: AssertionResponseHost): string {
  if (!(this.response.isRedirection && isPresent(this.response.location))) return "";
  const location = normalizeArgumentToRedirection.call(this, this.response.location);
  return ` redirect to <${location}>`;
}

/** @internal */
export function exceptionIfPresent(this: AssertionResponseHost): string {
  const ex = this.request?.env?.["action_dispatch.exception"];
  if (ex == null || ex === false) return "";
  return `\n\nException while processing request: ${new UnexpectedError(ex as Error).message}\n`;
}

/** @internal */
export function responseBodyIfShort(this: AssertionResponseHost): string {
  const body = (this.response.body ?? "") as string;
  if (body.length > 500) return "";
  return `\nResponse body: ${body}`;
}

export type ResponseAssertions = {
  assertResponse: typeof assertResponse;
  assertRedirectedTo: typeof assertRedirectedTo;
  assertInBody: typeof assertInBody;
  assertNotInBody: typeof assertNotInBody;
  /** @internal */
  parameterize: typeof parameterize;
  /** @internal */
  normalizeArgumentToRedirection: typeof normalizeArgumentToRedirection;
  /** @internal */
  generateResponseMessage: typeof generateResponseMessage;
  /** @internal */
  responseBodyIfShort: typeof responseBodyIfShort;
  /** @internal */
  exceptionIfPresent: typeof exceptionIfPresent;
  /** @internal */
  locationIfRedirected: typeof locationIfRedirected;
  /** @internal */
  codeWithName: typeof codeWithName;
};

export const ResponseAssertions = {
  assertResponse,
  assertRedirectedTo,
  assertInBody,
  assertNotInBody,
  parameterize,
  normalizeArgumentToRedirection,
  generateResponseMessage,
  responseBodyIfShort,
  exceptionIfPresent,
  locationIfRedirected,
  codeWithName,
};
