import { File } from "@blazetrails/ruby-compat/file";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";

export { NoMethodError };

import { CookieJar, type RequestCookieMethodsHost } from "../middleware/cookies.js";
import type { FlashHash } from "../middleware/flash.js";
import type { Session } from "../request/session.js";
import { UploadedFile } from "@blazetrails/rack-test";
import { ActionDispatch } from "../../namespaces.js";

/** @internal */
export interface TestProcessRequest extends RequestCookieMethodsHost {
  session: Session;
  flash: Promise<FlashHash>;
}

/** @internal */
export interface TestProcessResponse {
  redirectUrl?: string;
}

/** @internal */
export interface TestProcessHost {
  request: TestProcessRequest;
  response: TestProcessResponse;
  /** @internal */
  _cookieJar?: CookieJar;
  fileFixture?(path: string | Pathname): Pathname;
  constructor: {
    fileFixturePath?: string | Pathname | null;
  };
}

export function fileFixtureUpload(
  this: TestProcessHost,
  path: string | Pathname,
  mimeType?: string | null,
  binary: boolean = false,
): UploadedFile {
  if (this.constructor.fileFixturePath != null && !File.isExist(path)) {
    path = this.fileFixture!(path);
  }

  return new UploadedFile(path, mimeType ?? null, binary);
}

export const fixtureFileUpload = fileFixtureUpload;

export function assigns(this: TestProcessHost, key: string | null = null): unknown {
  throw new NoMethodError(
    'assigns has been extracted to a gem. To continue using it,\n        add `gem "rails-controller-testing"` to your Gemfile.',
  );
}

export function session(this: TestProcessHost): Session {
  return this.request.session;
}

export function flash(this: TestProcessHost): Promise<FlashHash> {
  return this.request.flash;
}

export function cookies(this: TestProcessHost): CookieJar {
  if (!this._cookieJar) {
    this._cookieJar = CookieJar.build(this.request, this.request.cookies);
  }
  return this._cookieJar;
}

export function redirectToUrl(this: TestProcessHost): string | undefined {
  return this.response.redirectUrl;
}

export const TestProcess = {
  fileFixtureUpload,
  fixtureFileUpload,
  assigns,
  session,
  flash,
  cookies,
  redirectToUrl,
};

export const FixtureFile = {
  fileFixtureUpload,
  fixtureFileUpload,
};
ActionDispatch.TestProcess = TestProcess;
