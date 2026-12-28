import type {} from "@blazetrails/vitest-matchers";
import { readFileSync } from "node:fs";
import { Nokogiri } from "@blazetrails/nokogiri";
import { OmniAuth } from "@blazetrails/omniauth";
import { StrategyTestCase } from "@blazetrails/omniauth/test/strategy-test-case.js";
import type { MockResponse, Request } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { SAML } from "../lib/omniauth-saml.js";

await Nokogiri.loadPath["nokogiri/extension"]();

OmniAuth.config().logger = new Logger(null);
OmniAuth.config().setRequestValidationPhase(() => null);

export function readXml(filename = "example_response"): string {
  return readFileSync(new URL(`./support/messages/${filename}.xml`, import.meta.url), "utf8");
}

export function loadXml(filename?: string): string {
  return Base64.encode64(readXml(filename));
}

export type SamlOptions = Record<string, unknown>;

export class SamlTestCase {
  private session: Session | null = null;

  constructor(readonly samlOptions: SamlOptions) {}

  async post(
    uri: string,
    params: object = {},
    env: Record<string, unknown> = {},
  ): Promise<MockResponse> {
    this.session ??= new Session(
      StrategyTestCase.app.call({
        appResponse: () => null,
        strategy: () => [SAML, this.samlOptions],
        lastRequest: () => this.lastRequest,
      }),
    );
    await this.session.post(uri, params, env);
    return this.lastResponse;
  }

  get lastResponse(): MockResponse {
    return this.session!.lastResponse();
  }

  get lastRequest(): Request {
    return this.session!.lastRequest();
  }

  get rackSession(): Record<string, unknown> {
    return this.lastRequest.env["rack.session"];
  }
}
