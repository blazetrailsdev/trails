import { fetch } from "@blazetrails/ruby-compat/hash";
import { Trails } from "../trails.js";
import {
  ActionableExceptions,
  ActionDispatch,
  AssumeSSL,
  Callbacks,
  ContentSecurityPolicyMiddleware,
  PermissionsPolicyMiddleware,
  Cookies,
  Executor,
  Flash,
  HostAuthorization,
  MiddlewareStack,
  PublicExceptions,
  RemoteIp,
  Reloader,
  RequestId,
  ServerTiming,
  ShowExceptions,
  SSL,
  Static,
} from "@blazetrails/actionpack/action-dispatch";
import type { ExecutorLike, MiddlewareFactory } from "@blazetrails/actionpack/action-dispatch";
import {
  ConditionalGet,
  ETag,
  Head,
  Lock,
  MethodOverride,
  Rack,
  Runtime,
  Sendfile,
  TempfileReaper,
} from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbRequireLoaded as require } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { DatabaseSelector, ShardSelector } from "@blazetrails/activerecord";
import { Logger } from "../rack/logger.js";
import { SilenceRequest } from "../rack/silence-request.js";
import type { Configuration } from "./configuration.js";
import type { Root } from "../paths.js";

export interface DefaultStackHostApp {
  config: Configuration;
  executor: ExecutorLike;
  reloader: ExecutorLike;
}

export class DefaultMiddlewareStack {
  readonly app: DefaultStackHostApp;
  readonly config: Configuration;
  readonly paths: Root;

  constructor(app: DefaultStackHostApp, config: Configuration, paths: Root) {
    this.app = app;
    this.config = config;
    this.paths = paths;
  }

  buildStack(): MiddlewareStack {
    const stack = new MiddlewareStack();
    const config = this.config;

    if (rbFArray(config.hosts).length !== 0) {
      stack.use(HostAuthorization, config.hosts, config.hostAuthorization);
    }

    if (config.assumeSsl) {
      stack.use(AssumeSSL);
    }

    if (config.forceSsl) {
      stack.use(SSL, {
        ...config.sslOptions,
        sslDefaultRedirectStatus: config.actionDispatch.sslDefaultRedirectStatus,
      });
    }

    stack.use(Sendfile, config.actionDispatch.xSendfileHeader);

    if (config.publicFileServer.enabled) {
      const headers = config.publicFileServer.headers ?? {};
      stack.use(Static, this.paths.get("public")!.first(), {
        index: config.publicFileServer.indexName,
        headers,
      });
    }

    let rackCache;
    if ((rackCache = this.loadRackCache()) != null) {
      require("action_dispatch/http/rack_cache");
      stack.use(Rack.Cache as MiddlewareFactory, rackCache);
    }

    if (config.allowConcurrency === false) {
      stack.use(Lock);
    }

    stack.use(Executor, this.app.executor);

    if (config.serverTiming) stack.use(ServerTiming);
    stack.use(Runtime);
    if (!config.apiOnly) stack.use(MethodOverride);
    stack.use(RequestId, { header: config.actionDispatch.requestIdHeader });
    stack.use(
      RemoteIp,
      config.actionDispatch.ipSpoofingCheck,
      config.actionDispatch.trustedProxies,
    );

    const path = config.silenceHealthcheckPath;
    if (path != null) {
      stack.use(SilenceRequest, { path });
    }

    stack.use(Logger, config.logTags);
    stack.use(ShowExceptions, this._showExceptionsApp());
    stack.use(ActionDispatch.DebugExceptions, this.app, config.debugExceptionResponseFormat);

    if (config.considerAllRequestsLocal) {
      stack.use(ActionableExceptions);
    }

    if (config.isReloadingEnabled()) {
      stack.use(Reloader, this.app.reloader);
    }

    stack.use(Callbacks);

    if (!config.apiOnly) {
      stack.use(Cookies);
    }

    if (!config.apiOnly && config.sessionStore() != null) {
      if (
        config.forceSsl &&
        fetch(config.sslOptions as Record<string, unknown>, "secureCookies", true) &&
        !("secure" in config.sessionOptions)
      ) {
        config.sessionOptions.secure = true;
      }
      stack.use(config.sessionStore()!, config.sessionOptions);
    }

    if (!config.apiOnly) {
      stack.use(Flash);
      stack.use(ContentSecurityPolicyMiddleware);
      if (config.permissionsPolicy() != null) stack.use(PermissionsPolicyMiddleware);
    }

    stack.use(Head);
    stack.use(ConditionalGet);
    stack.use(ETag, "no-cache");

    if (!config.apiOnly) stack.use(TempfileReaper);

    if (config.isRespondTo("activeRecord")) {
      const selectorOptions = config.activeRecord.databaseSelector;
      if (selectorOptions != null) {
        const resolver = config.activeRecord.databaseResolver;
        const context = config.activeRecord.databaseResolverContext;

        stack.use(DatabaseSelector, resolver, context, selectorOptions);
      }

      const shardResolver = config.activeRecord.shardResolver;
      if (shardResolver != null) {
        const options = config.activeRecord.shardSelector ?? {};

        stack.use(ShardSelector, shardResolver, options);
      }
    }

    return stack;
  }

  /** @internal */
  private loadRackCache(): Record<string, unknown> | null {
    const rackCache = this.config.actionDispatch.rackCache as unknown;
    if (rackCache == null || rackCache === false) return null;

    try {
      require("rack/cache");
    } catch (error) {
      if (!(error instanceof LoadError)) throw error;
      error.message += " Be sure to add rack-cache to your Gemfile";
      throw error;
    }

    if (rackCache === true) {
      return {
        metastore: "rails:/",
        entitystore: "rails:/",
        verbose: false,
      };
    } else {
      return rackCache as Record<string, unknown>;
    }
  }

  /** @internal */
  private _showExceptionsApp(): unknown {
    return this.config.exceptionsApp ?? new PublicExceptions(Trails.publicPath()!);
  }
}
