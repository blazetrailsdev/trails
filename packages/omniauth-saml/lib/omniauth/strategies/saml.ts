import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Strategy, type Options, type StrategyHost } from "@blazetrails/omniauth/strategy.js";
import {
  ClassMethods,
  type ClassMethodsHost,
} from "@blazetrails/omniauth/strategy/class-methods.js";
import {
  QUERY_STRING,
  RACK_REQUEST_QUERY_HASH,
  RACK_REQUEST_QUERY_STRING,
  Response as RackResponse,
  Utils,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import {
  Hash,
  eachPair,
  hashAref,
  hashAset,
  hashClear,
  hashDelete,
  slice,
} from "@blazetrails/ruby-compat/hash";
import { include, included, inherited, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import {
  isPlainHash,
  rbInspect,
  rbModToS,
  rbObjIsProc,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { URI, Error as URIError } from "@blazetrails/ruby-compat/uri";
import type { RequestedAttribute } from "../../ruby-saml/attribute-service.js";
import type { Attributes, AttributeValues } from "../../ruby-saml/attributes.js";
import { Authrequest } from "../../ruby-saml/authrequest.js";
import { Logoutrequest } from "../../ruby-saml/logoutrequest.js";
import { Logoutresponse } from "../../ruby-saml/logoutresponse.js";
import { Metadata } from "../../ruby-saml/metadata.js";
import { Response, type ResponseOptions } from "../../ruby-saml/response.js";
import { SamlMessage } from "../../ruby-saml/saml-message.js";
import { Settings } from "../../ruby-saml/settings.js";
import { SloLogoutrequest } from "../../ruby-saml/slo-logoutrequest.js";
import { SloLogoutresponse } from "../../ruby-saml/slo-logoutresponse.js";
import { ValidationError as RubySamlValidationError } from "../../ruby-saml/validation-error.js";
import { SignedDocument } from "../../ruby-saml/xml-security.js";
import { ValidationError } from "./saml/validation-error.js";

type SAMLClass = ClassMethodsHost & typeof ClassMethods;
type Params = Record<string, unknown>;
type Fetcher = <T extends object>(
  this: { prototype: T },
  block?: (this: T, context: T) => unknown,
) => unknown;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SAML extends StrategyHost {}

export class SAML {
  static readonly ValidationError: typeof ValidationError = ValidationError;

  /** @noRailsEquivalent PERMANENT */
  static [inherited](subclass: ClassMethodsHost): void {
    Strategy[included](subclass);
  }

  static readonly RUBYSAML_RESPONSE_OPTIONS: readonly string[] = Response.AVAILABLE_OPTIONS;

  static readonly DEFAULT_SLO_RELAY_STATE_VALIDATOR = (
    relayState: string | null,
    _request: unknown,
  ): boolean => {
    if (relayState == null || relayState === "") return true;

    if (relayState.startsWith("//")) return false;

    let uri;
    try {
      uri = URI.parse(relayState);
    } catch (e) {
      if (!(e instanceof URIError)) throw e;
      return false;
    }

    if (!uri.isRelative()) return false;

    const path = uri.path;
    return path != null && path.startsWith("/");
  };

  /** @noRailsEquivalent PERMANENT */
  declare static args: (args?: unknown) => unknown[] | undefined;
  /** @noRailsEquivalent PERMANENT */
  declare static option: (name: string, value?: unknown) => unknown;
  /** @noRailsEquivalent PERMANENT */
  declare static configure: (
    options?: Params | null,
    block?: (options: Options) => unknown,
  ) => unknown;
  /** @noRailsEquivalent PERMANENT */
  declare static uid: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static info: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static extra: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static credentials: Fetcher;

  /** @internal */
  _nameId: string | null = null;
  /** @internal */
  _sessionIndex: string | null = null;
  /** @internal */
  _attributes: Attributes | null = null;
  /** @internal */
  _responseObject: Response | null = null;
  /** @internal */
  _requestPathPattern: RegExp | null = null;

  /** @noRailsEquivalent PERMANENT */
  static defaultOptions(this: ClassMethodsHost): Options {
    if (this !== (SAML as unknown) && !Object.hasOwn(this, "_defaultOptions")) {
      this.defaultOptions = SAML.defaultOptions;
      ClassMethods.defaultOptions.call(this);
      SAML[inherited](this);
    }
    return ClassMethods.defaultOptions.call(this);
  }

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block = rbObjIsProc(args.at(-1)) ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as SAMLClass;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
  }

  async requestPhase(): Promise<unknown> {
    const authnRequest = new Authrequest();

    return await this.withSettings(async (settings) => {
      return await this.redirect(
        await authnRequest.create(settings, this.additionalParamsForAuthnRequest()),
      );
    });
  }

  /** @missingRailsName ! — PERMANENT */
  async callbackPhase(): Promise<unknown> {
    try {
      if (!rtest(this.request().params["SAMLResponse"]))
        throw new ValidationError("SAML response missing");

      return await this.withSettings(async (settings) => {
        return await this.handleResponse(
          this.request().params["SAMLResponse"] as string,
          this.optionsForResponseObject(),
          settings,
          async () => {
            return await rbCallSuper(this, SAML.prototype.callbackPhase);
          },
        );
      });
    } catch (e) {
      if (e instanceof ValidationError) return await this.failBang("invalid-ticket", e);
      if (e instanceof RubySamlValidationError) return await this.failBang("invalid-ticket", e);
      throw e;
    }
  }

  responseFingerprint(): string {
    let response = this.request().params["SAMLResponse"] as string;
    response = /^</m.test(response)
      ? response
      : new TextDecoder().decode(Base64.decode64(response));
    const { document } = new SignedDocument(response);
    const certElement = document.atXpath("//ds:X509Certificate", { ds: SamlMessage.DSIG });
    const base64Cert = certElement!.text();
    const certText = Base64.decode64(base64Cert);
    const cert = new OpenSSL.X509.Certificate(certText);
    return Digest.SHA1.hexdigest(cert.toDer()).toUpperCase().match(/../g)!.join(":");
  }

  async otherPhase(): Promise<unknown> {
    if (this.requestPathPattern().test(this.currentPath())) {
      if (!rtest(this.env["omniauth.strategy"])) this.env["omniauth.strategy"] = this;
      await this.setupPhase();

      if (this.isOnSubpath("metadata")) {
        return await this.otherPhaseForMetadata();
      } else if (this.isOnSubpath("slo")) {
        if (!this.isSloEnabled()) return this.sloDisabledResponse();

        return await this.otherPhaseForSlo();
      } else if (this.isOnSubpath("spslo")) {
        if (!this.isSloEnabled()) return this.sloDisabledResponse();

        return await this.otherPhaseForSpslo();
      } else {
        return await this.callAppBang();
      }
    } else {
      return await this.callAppBang();
    }
  }

  findAttributeBy(keys: readonly string[]): AttributeValues {
    for (const key of keys) {
      if (this._attributes!.get(key) != null) return this._attributes!.get(key);
    }

    return null;
  }

  async mockRequestCall(): Promise<unknown> {
    const queryHash = Object.assign(
      this.request().GET,
      slice(this.additionalParamsForAuthnRequest(), "RelayState"),
    );
    const queryString = Utils.buildQuery(queryHash as Parameters<typeof Utils.buildQuery>[0]);

    this.request().setHeader(QUERY_STRING, queryString);
    this.request().setHeader(RACK_REQUEST_QUERY_STRING, queryString);
    this.request().setHeader(RACK_REQUEST_QUERY_HASH, queryHash);

    return await rbCallSuper(this, SAML.prototype.mockRequestCall);
  }

  private requestPathPattern(): RegExp {
    return (this._requestPathPattern ??= new RegExp(`^${regexpEscape(this.requestPath())}(/|$)`));
  }

  private isOnSubpath(subpath: string): boolean {
    return this.isOnPath(`${this.requestPath()}/${subpath}`);
  }

  private async handleResponse(
    rawResponse: string,
    opts: ResponseOptions,
    settings: Settings,
    block: () => unknown,
  ): Promise<unknown> {
    const response = new Response(rawResponse, { ...opts, settings });
    response.attributes.set("fingerprint", settings.idpCertFingerprint);
    response.soft = false;

    await response.isValid();
    this._nameId = response.nameId;
    this._sessionIndex = response.sessionindex;
    this._attributes = response.attributes;
    this._responseObject = response;

    await hashAset(this.session(), "saml_uid", this._nameId);
    await hashAset(this.session(), "saml_session_index", this._sessionIndex);
    return await block();
  }

  private async sloRelayState(): Promise<unknown> {
    if (
      Object.hasOwn(this.request().params, "RelayState") &&
      this.request().params["RelayState"] !== ""
    ) {
      const relayState = this.request().params["RelayState"] as string;

      if (await this.isValidSloRelayState(relayState)) return relayState;
    }

    return await this.defaultSloRelayState();
  }

  private async isValidSloRelayState(relayState: string): Promise<boolean> {
    const validator = this.options.get("sloRelayStateValidator");

    if (rbObjRespondTo(validator, "call"))
      return rtest(await this.callSloRelayStateValidator(validator, relayState));

    return rtest(validator);
  }

  private async callSloRelayStateValidator(
    validator: unknown,
    relayState: string,
  ): Promise<unknown> {
    if (rbProcArity(validator) === 0) return await rbProcCall(validator);
    if (rbProcArity(validator) === 1) return await rbProcCall(validator, relayState);
    return await rbProcCall(validator, relayState, this.request());
  }

  private async defaultSloRelayState(): Promise<unknown> {
    const sloDefaultRelayState = this.options.get("sloDefaultRelayState");

    if (!rbObjRespondTo(sloDefaultRelayState, "call")) return sloDefaultRelayState;
    if (rbProcArity(sloDefaultRelayState) === 0) return await rbProcCall(sloDefaultRelayState);
    return await rbProcCall(sloDefaultRelayState, this.request());
  }

  private async handleLogoutResponse(rawResponse: string, settings: Settings): Promise<unknown> {
    const logoutResponse = new Logoutresponse(rawResponse, settings, {
      matchesRequestId: (await hashAref(this.session(), "saml_transaction_id")) as string | null,
    });
    logoutResponse.soft = false;
    await logoutResponse.validate();

    await hashDelete(this.session(), "saml_uid");
    await hashDelete(this.session(), "saml_transaction_id");
    await hashDelete(this.session(), "saml_session_index");

    return await this.redirect(await this.sloRelayState());
  }

  private async handleLogoutRequest(rawRequest: string, settings: Settings): Promise<unknown> {
    const logoutRequest = new SloLogoutrequest(rawRequest, {
      ...{ settings },
      ...{ getParams: this.request().params },
    });

    if (
      (await logoutRequest.isValid()) &&
      logoutRequest.nameId === (await hashAref(this.session(), "saml_uid"))
    ) {
      await rbProcCall(this.options.get("idpSloSessionDestroy"), this.env, this.session());

      const logoutRequestId = logoutRequest.id;
      const logoutResponse = await new SloLogoutresponse().create(settings, logoutRequestId, null, {
        RelayState: await this.sloRelayState(),
      });
      return await this.redirect(logoutResponse);
    } else {
      throw new ValidationError(
        `SAML failed to process LogoutRequest (${logoutRequest.errors.join(", ")})`,
      );
    }
  }

  private async generateLogoutRequest(settings: Settings): Promise<string> {
    const logoutRequest = new Logoutrequest();

    await hashAset(this.session(), "saml_transaction_id", logoutRequest.uuid);

    if (settings.nameIdentifierValue == null) {
      settings.nameIdentifierValue = (await hashAref(this.session(), "saml_uid")) as string | null;
    }

    if (settings.sessionindex == null) {
      settings.sessionindex = (await hashAref(this.session(), "saml_session_index")) as
        string | null;
    }

    return await logoutRequest.create(settings, { RelayState: await this.sloRelayState() });
  }

  private async withSettings(block: (settings: Settings) => unknown): Promise<unknown> {
    if (!rtest(this.options.get("assertionConsumerServiceUrl")))
      this.options.set("assertionConsumerServiceUrl", this.callbackUrl());
    return await block(new Settings(this.options));
  }

  private optionsForResponseObject(): ResponseOptions {
    const opts = this.options.select((k: unknown) =>
      SAML.RUBYSAML_RESPONSE_OPTIONS.includes(String(k)),
    );

    const newHash: Params = {};
    eachPair(opts as unknown as Hash<string, unknown>, (key, value) => {
      newHash[key] = value;
    });
    return newHash;
  }

  private async otherPhaseForMetadata(): Promise<unknown> {
    return await this.withSettings((settings) => {
      const response = new Metadata();

      if ((this.options.get("requestAttributes") as unknown[]).length > 0)
        this.addRequestAttributesTo(settings);

      return new RackResponse(response.generate(settings), 200, {
        "content-type": "application/xml",
      }).finish();
    });
  }

  private async otherPhaseForSlo(): Promise<unknown> {
    return await this.withSettings(async (settings) => {
      if (rtest(this.request().params["SAMLResponse"])) {
        return await this.handleLogoutResponse(
          this.request().params["SAMLResponse"] as string,
          settings,
        );
      } else if (rtest(this.request().params["SAMLRequest"])) {
        return await this.handleLogoutRequest(
          this.request().params["SAMLRequest"] as string,
          settings,
        );
      } else {
        throw new ValidationError("SAML logout response/request missing");
      }
    });
  }

  private async otherPhaseForSpslo(): Promise<unknown> {
    if (rtest(this.options.get("idpSloServiceUrl"))) {
      return await this.withSettings(async (settings) => {
        return await this.redirect(await this.generateLogoutRequest(settings));
      });
    } else {
      return new RackResponse("Not Implemented", 501, { "content-type": "text/html" }).finish();
    }
  }

  private isSloEnabled(): boolean {
    return rtest(this.options.get("sloEnabled"));
  }

  private sloDisabledResponse(): unknown {
    return new RackResponse("Not Implemented", 501, { "content-type": "text/html" }).finish();
  }

  private addRequestAttributesTo(settings: Settings): void {
    const attributeServiceName = this.options.get("attributeServiceName") as string | null;
    settings.attributeConsumingService.serviceName(attributeServiceName);
    settings.spEntityId = this.options.get("spEntityId") as string | null;

    for (const attribute of this.options.get("requestAttributes") as RequestedAttribute[]) {
      settings.attributeConsumingService.addAttribute(attribute);
    }
  }

  private additionalParamsForAuthnRequest(): Params {
    const additionalParams: Params = {};
    const runtimeRequestParameters = this.options.delete("idpSsoServiceUrlRuntimeParams");

    if (rtest(runtimeRequestParameters)) {
      eachPair(
        runtimeRequestParameters as Hash<string, string>,
        (requestParamKey, mappedParamKey) => {
          if (Object.hasOwn(this.request().params, requestParamKey))
            additionalParams[mappedParamKey] = this.request().params[requestParamKey];
        },
      );
    }
    return additionalParams;
  }
}

include(SAML, Strategy);

SAML.option("nameIdentifierFormat", null);
SAML.option("idpSsoServiceUrlRuntimeParams", { RelayState: "RelayState" });
SAML.option("requestAttributes", [
  {
    name: "email",
    nameFormat: "urn:oasis:names:tc:SAML:2.0:attrname-format:basic",
    friendlyName: "Email address",
  },
  {
    name: "name",
    nameFormat: "urn:oasis:names:tc:SAML:2.0:attrname-format:basic",
    friendlyName: "Full name",
  },
  {
    name: "first_name",
    nameFormat: "urn:oasis:names:tc:SAML:2.0:attrname-format:basic",
    friendlyName: "Given name",
  },
  {
    name: "last_name",
    nameFormat: "urn:oasis:names:tc:SAML:2.0:attrname-format:basic",
    friendlyName: "Family name",
  },
]);
SAML.option("attributeServiceName", "Required attributes");
SAML.option("attributeStatements", {
  name: ["name"],
  email: ["email", "mail"],
  firstName: ["first_name", "firstname", "firstName"],
  lastName: ["last_name", "lastname", "lastName"],
});
SAML.option("sloDefaultRelayState");
SAML.option("sloEnabled", true);
SAML.option("sloRelayStateValidator", SAML.DEFAULT_SLO_RELAY_STATE_VALIDATOR);
SAML.option("uidAttribute");
SAML.option("idpSloSessionDestroy", (_env: unknown, session: Record<string, unknown>) =>
  hashClear(session),
);

SAML.uid(function () {
  if (rtest(this.options.get("uidAttribute"))) {
    const ret = this.findAttributeBy([this.options.get("uidAttribute") as string]);
    if (ret == null)
      throw new ValidationError(
        `SAML response missing '${String(this.options.get("uidAttribute"))}' attribute`,
      );
    return ret;
  } else {
    return this._nameId;
  }
});

SAML.info(function () {
  const foundAttributes: [string, unknown][] = [];
  eachPair(this.options.get("attributeStatements") as Hash<string, string[]>, (key, values) => {
    const attribute = this.findAttributeBy(values);
    foundAttributes.push([key, attribute]);
  });

  return Object.fromEntries(foundAttributes);
});

SAML.extra(function () {
  return {
    rawInfo: this._attributes,
    sessionIndex: this._sessionIndex,
    responseObject: this._responseObject,
  };
});

type SAMLStrategy = typeof SAML;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let SAML: SAMLStrategy;
  }
}

Strategies.SAML = SAML;

OmniAuth.config().addCamelization("saml", "SAML");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SAML, null, "OmniAuth::Strategies::SAML"]]);
