import type { Tagger } from "../rack/logger.js";
import type { MiddlewareFactory } from "@blazetrails/actionpack/action-dispatch";
import {
  ActionDispatch,
  ContentSecurityPolicy,
  HostAuthorization,
  PermissionsPolicy,
  type NonceGenerator,
} from "@blazetrails/actionpack/action-dispatch";
import {
  FileUpdateChecker,
  getEnv,
  InheritableOptions,
  isPresent,
  type Logger,
  OrderedOptions,
  setUtcToLocalReturnsUtcOffsetTimes,
  SimpleFormatter,
} from "@blazetrails/activesupport";
import { ConfigurationFile } from "@blazetrails/activesupport/configuration-file";
import { HTML } from "@blazetrails/html-sanitizer";
import * as Nokogiri from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { File } from "@blazetrails/ruby-compat/file";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { isPlainHash, rbModName, rbObjAsString, rbObjId } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { LogSubscriber, reverseMergeBang, wrap } from "@blazetrails/activesupport";
import type { DatabaseConfigModule } from "../database.js";
import { Configuration as EngineConfiguration } from "../engine/configuration.js";
import { SourceAnnotationExtractor, type Annotation } from "../source-annotation-extractor.js";
import { Trails, type ConfigurationRegistry, type CustomRegistry } from "../trails.js";
import type { Root } from "../paths.js";
import { DummyConfig } from "./dummy-config.js";

declare module "@blazetrails/ruby-compat/object" {
  interface TrailsConfiguration extends ConfigurationRegistry {
    x: Custom;
  }
}

export interface PublicFileServer {
  enabled: boolean;
  indexName: string;
  headers: Record<string, string> | null;
}
export type SslOptions = {
  hsts?: { subdomains?: boolean } | boolean;
  secureCookies?: boolean;
  redirect?: unknown;
};
type WeekDay =
  ":sunday" | ":monday" | ":tuesday" | ":wednesday" | ":thursday" | ":friday" | ":saturday";
type Host = string | RegExp | IPAddr | ((host: string) => boolean);
type LogLevel = "debug" | "info" | "warn" | "error" | "fatal" | "unknown";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _toPlainObject(object: unknown): unknown {
  if (Array.isArray(object)) return object.map(_toPlainObject);
  if (!(object instanceof Map)) return object;
  return Object.fromEntries([...object].map(([k, v]) => [rbObjAsString(k), _toPlainObject(v)]));
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Configuration extends ConfigurationRegistry {}

export class Configuration extends EngineConfiguration {
  constructor(root: Pathname | null = null) {
    super(root);
    this.encoding = Encoding.UTF_8;
    this.publicFileServer = new OrderedOptions() as unknown as PublicFileServer;
    this.publicFileServer.enabled = true;
    this.publicFileServer.indexName = "index";
    this._generators = this.appGenerators();
    this.x = new Custom();
  }

  allowConcurrency: boolean | "unsafe" | null = null;
  assetHost: string | null = null;
  considerAllRequestsLocal = false;
  filterParameters: Array<string | RegExp | ((key: string, value: unknown) => unknown)> = [];
  filterRedirect: Array<string | RegExp> = [];
  precompileFilterParameters: boolean | null = null;
  helpersPaths: string[] = [];
  private _hosts: Host[] | Host | null = Trails.env.isDevelopment()
    ? [
        ...HostAuthorization.ALLOWED_HOSTS_IN_DEVELOPMENT,
        ...stringSplit(String(ENV["TRAILS_DEVELOPMENT_HOSTS"] ?? ""), ",").map((host) =>
          host.trim(),
        ),
      ]
    : [];
  get hosts(): Host[] {
    return this._hosts as Host[];
  }

  set hosts(value: Host[] | Host | null) {
    this._hosts = value;
  }

  hostAuthorization: Record<string, unknown> = {};
  publicFileServer: PublicFileServer;
  assumeSsl = false;
  forceSsl = false;
  sslOptions: SslOptions = {};
  timeZone: string | null | false = "UTC";
  beginningOfWeek: WeekDay = ":monday";
  logger: unknown = null;
  /** @internal */
  private _logLevel: LogLevel | number | string = "debug";
  logFormatter: Logger["formatter"] = new SimpleFormatter();
  logTags: Tagger[] = [];
  logFileSize: number | null = null;
  autoflushLog = true;
  /** @internal */
  private _broadcastLogLevel: LogLevel | number | string | null = null;
  silenceHealthcheckPath: string | null = null;
  cacheClasses: boolean | null = null;
  cacheStore: unknown = [":file_store", `${this.root ?? ""}/tmp/cache/`];
  reloadClassesOnlyOnChange = true;
  fileWatcher: unknown = FileUpdateChecker;
  exceptionsApp: unknown = null;
  private _debugExceptionResponseFormat: "default" | "api" | null = null;
  x: Custom;
  railtiesOrder: Array<string | { instance(): unknown }> = [":all"];
  relativeUrlRoot: string | null = getEnv("TRAILS_RELATIVE_URL_ROOT") ?? null;
  requireMasterKey = false;
  private _secretKeyBase: string | null = null;
  credentials = new InheritableOptions(this.credentialsDefaults()) as InheritableOptions & {
    contentPath: Pathname;
    keyPath: Pathname;
  };
  console: { start(): unknown } | null = null;
  disableSandbox = false;
  sandboxByDefault = false;
  private _encoding!: Encoding | string;
  private _apiOnly = false;
  eagerLoad: boolean | null = null;
  addAutoloadPathsToLoadPath = true;
  rakeEagerLoad = false;
  /** @noRailsEquivalent CONVERGEABLE zeitwerk-check-name-error-reaches-task-abort */
  deferBootEagerLoad = false;
  serverTiming = false;
  domTestingDefaultHtmlVersion = ":html4";
  private _contentSecurityPolicy: ContentSecurityPolicy | null = null;
  contentSecurityPolicyReportOnly = false;
  contentSecurityPolicyNonceGenerator: NonceGenerator | null = null;
  contentSecurityPolicyNonceDirectives: readonly string[] | null = null;
  contentSecurityPolicyNonceAuto = false;
  private _permissionsPolicy: PermissionsPolicy | null = null;
  yjit = false;

  /** @internal */
  private _loadedConfigVersion: string | number | null = null;

  get loadedConfigVersion(): string | number | null {
    return this._loadedConfigVersion;
  }

  /** @inventedArm rbDbl2num — PERMANENT */
  loadDefaults(targetVersion: string | number): void {
    if (typeof targetVersion === "number") targetVersion = rbDbl2num(targetVersion);
    switch (rbObjAsString(targetVersion)) {
      case "5.0": {
        if (this.isRespondTo("actionController")) {
          const actionController = this.get("actionController") as Record<string, unknown>;
          actionController.perFormCsrfTokens = true;
          actionController.forgeryProtectionOriginCheck = true;
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.belongsToRequiredByDefault = true;
        }

        this.sslOptions = { hsts: { subdomains: true } };
        break;
      }
      case "5.1": {
        this.loadDefaults("5.0");

        if (this.isRespondTo("assets")) {
          const assets = this.get("assets") as Record<string, unknown>;
          assets.unknownAssetFallback = false;
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.formWithGeneratesRemoteForms = true;
        }
        break;
      }
      case "5.2": {
        this.loadDefaults("5.1");

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.cacheVersioning = true;
        }

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.useAuthenticatedCookieEncryption = true;
        }

        if (this.isRespondTo("activeSupport")) {
          const activeSupport = this.get("activeSupport") as Record<string, unknown>;
          activeSupport.useAuthenticatedMessageEncryption = true;
          activeSupport.hashDigestClass = OpenSSL.Digest.SHA1;
        }

        if (this.isRespondTo("actionController")) {
          const actionController = this.get("actionController") as Record<string, unknown>;
          actionController.defaultProtectFromForgery = true;
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.formWithGeneratesIds = true;
        }
        break;
      }
      case "6.0": {
        this.loadDefaults("5.2");

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.defaultEnforceUtf8 = false;
        }

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.useCookiesWithMetadata = true;
        }

        if (this.isRespondTo("actionMailer")) {
          const actionMailer = this.get("actionMailer") as Record<string, unknown>;
          actionMailer.deliveryJob = "ActionMailer::MailDeliveryJob";
        }

        if (this.isRespondTo("activeStorage")) {
          const activeStorage = this.get("activeStorage") as { queues: Record<string, unknown> };
          activeStorage.queues.analysis = "active_storage_analysis";
          activeStorage.queues.purge = "active_storage_purge";
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.collectionCacheVersioning = true;
        }
        break;
      }
      case "6.1": {
        this.loadDefaults("6.0");

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.hasManyInversing = true;
        }

        if (this.isRespondTo("activeJob")) {
          const activeJob = this.get("activeJob") as Record<string, unknown>;
          activeJob.retryJitter = 0.15;
        }

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.cookiesSameSiteProtection = ":lax";
          actionDispatch.sslDefaultRedirectStatus = 308;
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.formWithGeneratesRemoteForms = false;
          actionView.preloadLinksHeader = true;
        }

        if (this.isRespondTo("activeStorage")) {
          const activeStorage = this.get("activeStorage") as {
            trackVariants?: unknown;
            queues: Record<string, unknown>;
          };
          activeStorage.trackVariants = true;

          activeStorage.queues.analysis = null;
          activeStorage.queues.purge = null;
        }

        if (this.isRespondTo("actionMailbox")) {
          const actionMailbox = this.get("actionMailbox") as { queues: Record<string, unknown> };
          actionMailbox.queues.incineration = null;
          actionMailbox.queues.routing = null;
        }

        if (this.isRespondTo("actionMailer")) {
          const actionMailer = this.get("actionMailer") as Record<string, unknown>;
          actionMailer.deliverLaterQueueName = null;
        }

        setUtcToLocalReturnsUtcOffsetTimes(true);
        break;
      }
      case "7.0": {
        this.loadDefaults("6.1");

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.defaultHeaders = {
            "X-Frame-Options": "SAMEORIGIN",
            "X-XSS-Protection": "0",
            "X-Content-Type-Options": "nosniff",
            "X-Download-Options": "noopen",
            "X-Permitted-Cross-Domain-Policies": "none",
            "Referrer-Policy": "strict-origin-when-cross-origin",
          };
          actionDispatch.cookiesSerializer = ":json";
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.buttonToGeneratesButtonTag = true;
          actionView.applyStylesheetMediaDefault = false;
        }

        if (this.isRespondTo("activeSupport")) {
          const activeSupport = this.get("activeSupport") as Record<string, unknown>;
          activeSupport.hashDigestClass = OpenSSL.Digest.SHA256;
          activeSupport.keyGeneratorHashDigestClass = OpenSSL.Digest.SHA256;
          activeSupport.cacheFormatVersion = 7.0;
          activeSupport.executorAroundTestCase = true;
        }

        if (this.isRespondTo("actionMailer")) {
          const actionMailer = this.get("actionMailer") as Record<string, unknown>;
          actionMailer.smtpTimeout = 5;
        }

        if (this.isRespondTo("activeStorage")) {
          const activeStorage = this.get("activeStorage") as Record<string, unknown>;
          activeStorage.videoPreviewArguments =
            "-vf 'select=eq(n\\,0)+eq(key\\,1)+gt(scene\\,0.015),loop=loop=-1:size=2,trim=start_frame=1'" +
            " -frames:v 1 -f image2";

          activeStorage.variantProcessor = "vips";
          activeStorage.multipleFileFieldIncludeHidden = true;
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.verifyForeignKeysForFixtures = true;
          activeRecord.partialInserts = false;
          activeRecord.automaticScopeInversing = true;
        }

        if (this.isRespondTo("actionController")) {
          const actionController = this.get("actionController") as Record<string, unknown>;
          actionController.actionOnOpenRedirect = ":raise";
          actionController.wrapParametersByDefault = true;
        }
        break;
      }
      case "7.1": {
        this.loadDefaults("7.0");

        this.addAutoloadPathsToLoadPath = false;
        this.precompileFilterParameters = true;
        this.domTestingDefaultHtmlVersion = "HTML5" in Nokogiri ? ":html5" : ":html4";

        if (Trails.env.isLocal()) {
          this.logFileSize = 100 * 1024 * 1024;
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown> & {
            encryption: Record<string, unknown>;
          };
          activeRecord.runCommitCallbacksOnFirstSavedInstancesInTransaction = false;
          activeRecord.sqlite3AdapterStrictStringsByDefault = true;
          activeRecord.queryLogTagsFormat = "sqlcommenter";
          activeRecord.raiseOnAssignToAttrReadonly = true;
          activeRecord.belongsToRequiredValidatesForeignKey = false;
          activeRecord.beforeCommittedOnAllRecords = true;
          activeRecord.defaultColumnSerializer = null;
          activeRecord.encryption.hashDigestClass = OpenSSL.Digest.SHA256;
          activeRecord.encryption.supportSha1ForNonDeterministicEncryption = false;
          activeRecord.marshallingFormatVersion = 7.1;
          activeRecord.runAfterTransactionCallbacksInOrderDefined = true;
          activeRecord.generateSecureTokenOn = "initialize";
        }

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.defaultHeaders = {
            "X-Frame-Options": "SAMEORIGIN",
            "X-XSS-Protection": "0",
            "X-Content-Type-Options": "nosniff",
            "X-Permitted-Cross-Domain-Policies": "none",
            "Referrer-Policy": "strict-origin-when-cross-origin",
          };
          actionDispatch.debugExceptionLogLevel = ":error";
        }

        if (this.isRespondTo("activeSupport")) {
          const activeSupport = this.get("activeSupport") as Record<string, unknown>;
          activeSupport.cacheFormatVersion = 7.1;
          activeSupport.messageSerializer = ":json_allow_marshal";
          activeSupport.useMessageSerializerForMetadata = true;
          activeSupport.raiseOnInvalidCacheExpirationTime = true;
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.sanitizerVendor = HTML.Sanitizer.bestSupportedVendor();
        }

        if (this.isRespondTo("actionText")) {
          const actionText = this.get("actionText") as Record<string, unknown>;
          actionText.sanitizerVendor = HTML.Sanitizer.bestSupportedVendor();
        }
        break;
      }
      case "7.2": {
        this.loadDefaults("7.1");

        this.yjit = true;

        if (this.isRespondTo("activeStorage")) {
          const activeStorage = this.get("activeStorage") as Record<string, unknown>;
          activeStorage.webImageContentTypes = [
            "image/png",
            "image/jpeg",
            "image/gif",
            "image/webp",
          ];
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.postgresqlAdapterDecodeDates = true;
          activeRecord.validateMigrationTimestamps = true;
        }
        break;
      }
      case "8.0": {
        this.loadDefaults("7.2");

        if (this.isRespondTo("actionDispatch")) {
          const actionDispatch = this.get("actionDispatch") as Record<string, unknown>;
          actionDispatch.strictFreshness = true;
        }
        break;
      }
      case "8.1": {
        this.loadDefaults("8.0");

        this.yjit = !Trails.env.isLocal();

        if (this.isRespondTo("actionController")) {
          const actionController = this.get("actionController") as Record<string, unknown>;
          actionController.escapeJsonResponses = false;
          actionController.actionOnPathRelativeRedirect = ":raise";
        }

        if (this.isRespondTo("activeRecord")) {
          const activeRecord = this.get("activeRecord") as Record<string, unknown>;
          activeRecord.raiseOnMissingRequiredFinderOrderColumns = true;
        }

        if (this.isRespondTo("activeSupport")) {
          const activeSupport = this.get("activeSupport") as Record<string, unknown>;
          activeSupport.escapeJsSeparatorsInJson = false;
        }

        if (this.isRespondTo("actionView")) {
          const actionView = this.get("actionView") as Record<string, unknown>;
          actionView.renderTracker = "ruby";
          actionView.removeHiddenFieldAutocomplete = true;
        }
        break;
      }
      default:
        throw new RuntimeError(`Unknown version ${rbInspect(rbObjAsString(targetVersion))}`);
    }

    this._loadedConfigVersion = targetVersion;
  }

  autoloadLib({ ignore }: { ignore: string | string[] | null }): void {
    const lib = this.root!.join("lib");

    this.autoloadPaths.push(lib.toString());
    this.eagerLoadPaths.push(lib.toString());

    const ignoredAbspaths = wrap(ignore).map((path) => lib.join(path));
    Trails.autoloaders.main.ignore(ignoredAbspaths);
  }

  autoloadLibOnce({ ignore }: { ignore: string | string[] | null }): void {
    const lib = this.root!.join("lib");

    this.autoloadOncePaths.push(lib.toString());
    this.eagerLoadPaths.push(lib.toString());

    const ignoredAbspaths = wrap(ignore).map((path) => lib.join(path));
    Trails.autoloaders.once.ignore(ignoredAbspaths);
  }

  get colorizeLogging(): boolean {
    return LogSubscriber.colorizeLogging;
  }

  set colorizeLogging(val: boolean) {
    LogSubscriber.colorizeLogging = val;
    (this.generators() as unknown as { colorizeLogging: boolean }).colorizeLogging = val;
  }

  annotations(): typeof Annotation {
    return SourceAnnotationExtractor.Annotation;
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}:0x${(rbObjId(this) * 2).toString(16).padStart(14, "0")}>`;
  }

  /** @internal */
  private _sessionStore: unknown = null;
  /** @internal */
  private _sessionOptions: Record<string, unknown> = {};

  get secretKeyBase(): string {
    return (
      this._secretKeyBase ??
      ((this.secretKeyBase =
        getEnv("SECRET_KEY_BASE_DUMMY") != null
          ? this.generateLocalSecret()
          : (getEnv("SECRET_KEY_BASE") ??
            Trails.application!._credentials?.dig("secret_key_base") ??
            (Trails.env.isLocal() && this.generateLocalSecret()))) as string)
    );
  }

  set secretKeyBase(newSecretKeyBase: unknown) {
    if (newSecretKeyBase == null && Trails.env.isLocal()) {
      this._secretKeyBase = this.generateLocalSecret();
    } else if (typeof newSecretKeyBase === "string" && isPresent(newSecretKeyBase)) {
      this._secretKeyBase = newSecretKeyBase;
    } else if (newSecretKeyBase != null && newSecretKeyBase !== false) {
      throw new ArgumentError(
        `\`secret_key_base\` for ${Trails.env} environment must be a type of String, got: ${rbInspect(newSecretKeyBase)}\``,
      );
    } else {
      throw new ArgumentError(
        `Missing \`secret_key_base\` for '${Trails.env}' environment, set this string with \`bin/trails credentials:edit\``,
      );
    }
  }

  sessionStore(): MiddlewareFactory | null;
  sessionStore(newSessionStore: unknown, options?: Record<string, unknown>): unknown;
  sessionStore(newSessionStore?: unknown, options?: Record<string, unknown>): unknown {
    if (newSessionStore != null && newSessionStore !== false) {
      this._sessionStore = newSessionStore;
      return (this._sessionOptions = options ?? {});
    }
    if (this._sessionStore === ":disabled") return null;
    if (typeof this._sessionStore === "string" && this._sessionStore.startsWith(":")) {
      return ActionDispatch.Session.resolveStore(this._sessionStore);
    }
    return this._sessionStore;
  }

  isSessionStore(): unknown {
    return this._sessionStore;
  }

  contentSecurityPolicy(
    block?: (policy: ContentSecurityPolicy) => void,
  ): ContentSecurityPolicy | null {
    if (block) {
      return (this._contentSecurityPolicy = new ContentSecurityPolicy(block));
    } else {
      return this._contentSecurityPolicy;
    }
  }

  permissionsPolicy(block?: (policy: PermissionsPolicy) => void): PermissionsPolicy | null {
    if (block) {
      return (this._permissionsPolicy = new PermissionsPolicy(block));
    } else {
      return this._permissionsPolicy;
    }
  }

  get sessionOptions(): Record<string, unknown> {
    return this._sessionOptions;
  }
  set sessionOptions(value: Record<string, unknown>) {
    this._sessionOptions = value;
  }

  get encoding(): Encoding | string {
    return this._encoding;
  }
  set encoding(value: Encoding | string) {
    this._encoding = value;
    Encoding.defaultExternal = value;
    Encoding.defaultInternal = value;
  }

  get apiOnly(): boolean {
    return this._apiOnly;
  }
  set apiOnly(value: boolean) {
    this._apiOnly = value;
    this.generators().apiOnly = value;

    this._debugExceptionResponseFormat ??= "api";
  }

  get logLevel(): LogLevel | number | string {
    return this._logLevel;
  }

  set logLevel(level: LogLevel | number | string) {
    this._logLevel = level;
    this._broadcastLogLevel = level;
  }

  get broadcastLogLevel(): LogLevel | number | string | null {
    return this._broadcastLogLevel;
  }

  get debugExceptionResponseFormat(): "default" | "api" {
    return this._debugExceptionResponseFormat ?? "default";
  }
  set debugExceptionResponseFormat(value: "default" | "api" | null) {
    this._debugExceptionResponseFormat = value;
  }

  get enableReloading(): boolean {
    return !this.cacheClasses;
  }
  set enableReloading(value: boolean) {
    this.cacheClasses = !value;
  }
  isReloadingEnabled(): boolean {
    return this.enableReloading;
  }

  override paths(): Root {
    if (this._paths) return this._paths;
    const paths = super.paths();
    paths.add("config/database", { with: ["config/database.ts", "config/database.yml"] });
    paths.add("config/environment", { with: "config/environment.ts" });
    paths.add("lib/templates");
    paths.add("log", { with: `log/${Trails.env}.log` });
    paths.add("public");
    paths.add("public/javascripts");
    paths.add("public/stylesheets");
    paths.add("tmp");
    this._paths = paths;
    return paths;
  }

  /** @inventedArm if — PERMANENT */
  async loadDatabaseYaml(): Promise<Record<string, unknown>> {
    let path: string | undefined;
    if ((path = this.paths().get("config/database")!.existent()[0]) !== undefined) {
      const originalTrailsConfig = Trails.application!.config;

      try {
        Trails.application!.config = new DummyConfig(
          originalTrailsConfig,
        ) as unknown as Configuration;
        if (/\.[cm]?[jt]s$/.test(path)) {
          const mod = (await loadIseqEval(path, true)) as { default?: unknown };
          return (mod.default ?? {}) as Record<string, unknown>;
        }
        return _toPlainObject(ConfigurationFile.parse(new Pathname(path))) as Record<
          string,
          unknown
        >;
      } finally {
        Trails.application!.config = originalTrailsConfig;
      }
    } else {
      return {};
    }
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm loadIseqEval — PERMANENT
   */
  async databaseConfiguration(): Promise<DatabaseConfigModule> {
    try {
      const path = this.paths().get("config/database")!.existent()[0];
      const yaml = path !== undefined ? new Pathname(path) : null;

      let config: DatabaseConfigModule;
      if (yaml != null && yaml.isExist()) {
        let loadedYaml: Record<string, unknown>;
        if (/\.[cm]?[jt]s$/.test(String(yaml))) {
          const mod = (await loadIseqEval(String(yaml))) as { default?: unknown };
          loadedYaml = { ...((mod.default ?? mod) as Record<string, unknown>) };
        } else {
          loadedYaml = _toPlainObject(ConfigurationFile.parse(yaml)) as Record<string, unknown>;
        }
        const shared = loadedYaml.shared as Record<string, unknown> | null | undefined;
        delete loadedYaml.shared;
        if (shared != null && (shared as unknown) !== false) {
          for (const [, config] of Object.entries(loadedYaml)) {
            if (isPlainHash(config) && Object.values(config).every((v) => isPlainHash(v))) {
              if (isPlainHash(shared) && Object.values(shared).every((v) => isPlainHash(v))) {
                for (const [name, subConfig] of Object.entries(config)) {
                  if (shared[name] != null) {
                    reverseMergeBang(
                      subConfig as Record<string, unknown>,
                      shared[name] as Record<string, unknown>,
                    );
                  }
                }
              } else {
                for (const [, subConfig] of Object.entries(config)) {
                  reverseMergeBang(subConfig as Record<string, unknown>, shared);
                }
              }
            } else {
              reverseMergeBang(config as Record<string, unknown>, shared);
            }
          }
        }
        config = new Proxy(loadedYaml, {
          get(target, key, receiver) {
            if (typeof key === "string" && !Reflect.has(target, key)) return shared;
            return Reflect.get(target, key, receiver);
          },
        });
      } else if (getEnv("DATABASE_URL")) {
        config = {};
      } else {
        throw new RuntimeError(
          `Could not load database configuration. No such file - ${rbInspect(this.paths().get("config/database")!.toAry())}`,
        );
      }

      return config;
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      e.message = `Cannot load database configuration:\n${e.message}`;
      throw e;
    }
  }

  async defaultLogFile(): Promise<File> {
    const path = this.paths().get("log")!.first()!;
    if (!File.isExist(File.dirname(path))) {
      await FileUtils.mkdirPAsync(File.dirname(path));
    }

    const f = File.open(path, "a");
    f.binmode();
    f.sync = this.autoflushLog;
    return f;
  }

  /** @internal */
  private credentialsDefaults(): { contentPath: Pathname; keyPath: Pathname } {
    let contentPath = this.root!.join(`config/credentials/${Trails.env}.yml.enc`);
    if (!contentPath.isExist()) contentPath = this.root!.join("config/credentials.yml.enc");

    let keyPath = this.root!.join(`config/credentials/${Trails.env}.key`);
    if (!keyPath.isExist()) keyPath = this.root!.join("config/master.key");

    return { contentPath: contentPath, keyPath: keyPath };
  }

  /** @internal */
  private generateLocalSecret(): string {
    const keyFile = this.root!.join("tmp/local_secret.txt");

    if (!File.isExist(keyFile)) {
      const randomKey = SecureRandom.hex(64);
      FileUtils.mkdirP(keyFile.dirname());
      File.binwrite(keyFile, randomKey);
    }

    return new TextDecoder().decode(File.binread(keyFile));
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Custom extends CustomRegistry {}

export class Custom {
  [configuration: string]: any;
  #configurations: Record<string, unknown>;

  constructor() {
    this.#configurations = {};
  }

  methodMissing(method: string, ...args: unknown[]): unknown {
    if (method.endsWith("=")) {
      return (this.#configurations[method.slice(0, -1)] = args[0]);
    } else if (args.length === 0) {
      return fetch(
        this.#configurations,
        method,
        block(() => (this.#configurations[method] = new OrderedOptions())),
      );
    } else {
      throw new ArgumentError(
        `wrong number of arguments (given ${args.length}, expected 0) when reading configuration \`${method}\``,
      );
    }
  }

  respondToMissing(_symbol: string, _: boolean): boolean {
    return true;
  }
}

Object.setPrototypeOf(
  Custom.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(Custom.prototype) as object) as object, {
    get(target, method, receiver: Custom) {
      if (typeof method === "symbol" || method in target || receiver === Custom.prototype) {
        return Reflect.get(target, method, receiver);
      }
      return receiver.methodMissing(method);
    },
    set(target, method, value, receiver: Custom) {
      if (typeof method === "symbol" || method in target || receiver === Custom.prototype) {
        return Reflect.set(target, method, value, receiver);
      }
      receiver.methodMissing(`${method}=`, value);
      return true;
    },
    has(target, method) {
      return typeof method === "symbol"
        ? method in target
        : Custom.prototype.respondToMissing(method, false);
    },
  }),
);
