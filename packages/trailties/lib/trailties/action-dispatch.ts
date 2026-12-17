import "../constants.trailties-action-dispatch.generated.js";
import { TopLevel, onLoad } from "@blazetrails/activesupport";
import { RotationConfiguration } from "@blazetrails/activesupport/messages/rotation-configuration";
import {
  ActionDispatch,
  Request,
  deprecator,
  X_REQUEST_ID,
  URL as HttpURL,
  QueryParser,
  CacheRequest,
  Response,
  ExceptionWrapper,
  ParamBuilder,
  CookieJar,
  Mapper,
  type CustomProxies,
} from "@blazetrails/actionpack";
import { Trailtie as BaseTrailtie } from "../trailtie.js";
import { Trails } from "../trails.js";

export interface ActionDispatchConfig {
  xSendfileHeader: string | null;
  sslDefaultRedirectStatus?: number | null;
  ipSpoofingCheck: boolean;
  trustedProxies?: CustomProxies | null;
  showExceptions: "all" | "rescuable" | "none" | boolean;
  tldLength: number;
  ignoreAcceptHeader: boolean;
  rescueTemplates: Record<string, string>;
  rescueResponses: Record<string, string>;
  defaultCharset: string | null;
  rackCache: boolean | Record<string, unknown>;
  httpAuthSalt: string;
  signedCookieSalt: string;
  encryptedCookieSalt: string;
  encryptedSignedCookieSalt: string;
  authenticatedEncryptedCookieSalt: string;
  useAuthenticatedCookieEncryption: boolean;
  useCookiesWithMetadata: boolean;
  performDeepMunge: boolean;
  requestIdHeader: string;
  logRescuedResponses: boolean;
  debugExceptionLogLevel: ":debug" | ":info" | ":warn" | ":error" | ":fatal";
  strictFreshness: boolean;
  ignoreLeadingBrackets: boolean | null;
  strictQueryStringSeparator: boolean | null;
  verboseRedirectLogs: boolean;
  defaultHeaders: Record<string, string>;
  cookiesRotations: RotationConfiguration;
  alwaysWriteCookie?: boolean;
  encryptedCookieCipher?: string | null;
  signedCookieDigest?: string | null;
  cookiesSerializer?: string | null;
  cookiesDigest?: string | null;
  cookiesSameSiteProtection?: unknown;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    actionDispatch: ActionDispatchConfig;
  }
}

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("actionDispatch", {
      xSendfileHeader: null,
      ipSpoofingCheck: true,
      showExceptions: "all",
      tldLength: 1,
      ignoreAcceptHeader: false,
      rescueTemplates: {},
      rescueResponses: {},
      defaultCharset: null,
      rackCache: false,
      httpAuthSalt: "http authentication",
      signedCookieSalt: "signed cookie",
      encryptedCookieSalt: "encrypted cookie",
      encryptedSignedCookieSalt: "signed encrypted cookie",
      authenticatedEncryptedCookieSalt: "authenticated encrypted cookie",
      useAuthenticatedCookieEncryption: false,
      useCookiesWithMetadata: false,
      performDeepMunge: true,
      requestIdHeader: X_REQUEST_ID,
      logRescuedResponses: true,
      debugExceptionLogLevel: ":fatal",
      strictFreshness: false,
      ignoreLeadingBrackets: null,
      strictQueryStringSeparator: null,
      verboseRedirectLogs: false,
      defaultHeaders: {
        "X-Frame-Options": "SAMEORIGIN",
        "X-XSS-Protection": "1; mode=block",
        "X-Content-Type-Options": "nosniff",
        "X-Download-Options": "noopen",
        "X-Permitted-Cross-Domain-Policies": "none",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      },
      cookiesRotations: new RotationConfiguration(),
    } satisfies ActionDispatchConfig);

    this.initializer("action_dispatch.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("actionDispatch", deprecator());
    });

    this.initializer("action_dispatch.configure", async (app) => {
      this.config.afterInitialize(() => {
        const cookiesSerializer = this.config.actionDispatch.cookiesSerializer;
        if (
          typeof cookiesSerializer === "string" &&
          cookiesSerializer.includes("message_pack") &&
          TopLevel.ActiveSupport!.MessagePack === undefined
        ) {
          return TopLevel.ActiveSupport!.loadPath["active_support/message_pack"]();
        }
        return undefined;
      });

      HttpURL.secureProtocol = app.config.forceSsl;
      HttpURL.tldLength = app.config.actionDispatch.tldLength;

      if (app.config.actionDispatch.ignoreLeadingBrackets != null) {
        ParamBuilder.ignoreLeadingBrackets = app.config.actionDispatch.ignoreLeadingBrackets;
      }
      if (app.config.actionDispatch.strictQueryStringSeparator != null) {
        QueryParser.strictQueryStringSeparator =
          app.config.actionDispatch.strictQueryStringSeparator;
      }

      ActionDispatch.verboseRedirectLogs = app.config.actionDispatch.verboseRedirectLogs;

      onLoad("action_dispatch_request", function (this: typeof Request) {
        this.ignoreAcceptHeader = app.config.actionDispatch.ignoreAcceptHeader;
        Request.Utils.performDeepMunge = app.config.actionDispatch.performDeepMunge;
      });

      const configureResponse = function (this: typeof Response) {
        this.defaultCharset = app.config.actionDispatch.defaultCharset || `${app.config.encoding}`;
        this.defaultHeaders = app.config.actionDispatch.defaultHeaders;
      };
      await Trails.autoloaders.main.onSetup(() => {
        onLoad("action_dispatch_response", { runOnce: true }, configureResponse);
      });

      Object.assign(ExceptionWrapper.rescueResponses, this.config.actionDispatch.rescueResponses);
      Object.assign(ExceptionWrapper.rescueTemplates, this.config.actionDispatch.rescueTemplates);

      if (this.config.actionDispatch.alwaysWriteCookie == null) {
        this.config.actionDispatch.alwaysWriteCookie = Trails.env.isDevelopment();
      }
      CookieJar.alwaysWriteCookie = this.config.actionDispatch.alwaysWriteCookie;

      Mapper.routeSourceLocations = Trails.env.isDevelopment();

      CacheRequest.strictFreshness = app.config.actionDispatch.strictFreshness;
      ActionDispatch.testApp = app;
    });
  }
}
ActionDispatch.Railtie = Trailtie;
