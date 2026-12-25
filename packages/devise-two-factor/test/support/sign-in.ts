import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { ApplicationRecord } from "../trails-app/app/models/application-record.js";
import { teardown } from "./teardown.js";

export const EMAIL = "ada@example.com";
export const PASSWORD = "correct horse battery";

export type Scope = "user" | "admin" | "bypass_user";

export interface Warden {
  message(): string | null;
}

export class SignInTest extends IntegrationTest {
  async signIn(
    scope: Scope,
    params: Record<string, unknown>,
    options: Record<string, unknown> = {},
  ): Promise<boolean> {
    await this.post(`/${scope}s/sign-in`, {
      params: { [scope]: { email: EMAIL, password: PASSWORD, ...params } },
      ...options,
    });
    return await this.isSignedIn(scope);
  }

  async isSignedIn(scope: Scope, headers: Record<string, string> = {}): Promise<boolean> {
    await this.get(`/${scope}`, { headers });
    return this.response.body === "signed in";
  }

  async failureMessage(scope: Scope, params: Record<string, unknown>): Promise<string | null> {
    await this.post(`/${scope}s/sign-in`, {
      params: { [scope]: { email: EMAIL, password: PASSWORD, ...params } },
    });
    return (this.request.env["warden"] as Warden).message();
  }
}

export async function setup(name: string): Promise<SignInTest> {
  const t = new SignInTest(name);
  await t.beforeSetup();
  return t;
}

export { teardown };

export async function createUser<T extends ApplicationRecord>(
  className: string,
  attributes: Record<string, unknown> = {},
): Promise<T> {
  const klass = constGet(TopLevel, className) as typeof ApplicationRecord;
  return (await klass.createBang({
    email: EMAIL,
    password: PASSWORD,
    otp_required_for_login: true,
    otp_secret: klass.generateOtpSecret(),
    ...attributes,
  })) as T;
}
