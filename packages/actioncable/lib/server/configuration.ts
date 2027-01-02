import {
  camelize,
  type BroadcastLogger,
  type Logger,
  type ParameterFilter,
} from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { CONTENT_TYPE, type RackResponse } from "@blazetrails/rack";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbFRequire, rbRequireLoaded as require } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { Base } from "../connection/base.js";
import { SubscriptionAdapter } from "../namespaces.js";

const BUILT_IN_ADAPTERS: Record<string, () => Promise<Record<string, unknown>>> = {
  "action_cable/subscription_adapter/inline": () => import("../subscription-adapter/inline.js"),
  "action_cable/subscription_adapter/async": () => import("../subscription-adapter/async.js"),
  "action_cable/subscription_adapter/postgresql": () =>
    import("../subscription-adapter/postgresql.js"),
  "action_cable/subscription_adapter/redis": () => import("../subscription-adapter/redis.js"),
  "action_cable/subscription_adapter/test": () =>
    import("@blazetrails/actioncable/subscription-adapter/test"),
};

export class Configuration {
  logger: Logger | BroadcastLogger | null = null;
  logTags: unknown[];
  connectionClass: () => unknown;
  workerPoolSize: number;
  disableRequestForgeryProtection: boolean;
  allowedRequestOrigins: unknown;
  allowSameOriginAsHost: boolean;
  filterParameters: NonNullable<ConstructorParameters<typeof ParameterFilter>[0]>;
  cable: Record<string, unknown> | null = null;
  url: unknown;
  mountPath: unknown;
  precompileAssets: unknown;
  healthCheckPath: unknown;
  healthCheckApplication: (env: unknown) => RackResponse | Promise<RackResponse>;

  constructor() {
    this.logTags = [];

    this.connectionClass = () => Base;
    this.workerPoolSize = 4;

    this.disableRequestForgeryProtection = false;
    this.allowSameOriginAsHost = true;
    this.filterParameters = [];

    this.healthCheckApplication = (_env) => [
      200,
      { [CONTENT_TYPE]: "text/html", date: Time.now().httpdate() },
      [],
    ];
  }

  pubsubAdapter(): unknown {
    let adapter = fetch(
      this.cable!,
      "adapter",
      block(() => "redis"),
    );

    const pathToAdapter = `action_cable/subscription_adapter/${adapter}`;
    let feature: Record<string, unknown>;
    try {
      feature = require(pathToAdapter);
    } catch (e) {
      if (!(e instanceof LoadError)) throw e;
      const klass = rbObjClass(e) as typeof LoadError;
      if (e.path === pathToAdapter) {
        const error = new klass(
          `Could not load the '${adapter}' Action Cable pubsub adapter. Ensure that the adapter is spelled correctly in config/cable.yml and that you've added the necessary adapter package to your package.json.`,
        );
        excSetBacktrace(error, excBacktrace(e));
        throw error;
      } else {
        const error = new klass(
          `Error loading the '${adapter}' Action Cable pubsub adapter. Missing a package it depends on? ${e.message}`,
        );
        excSetBacktrace(error, excBacktrace(e));
        throw error;
      }
    }

    adapter = camelize(adapter);
    if (adapter === "Postgresql") adapter = "PostgreSQL";
    return feature[adapter];
  }

  /** @noRailsEquivalent PERMANENT */
  async loadPubsubAdapter(): Promise<void> {
    const adapter = fetch(
      this.cable!,
      "adapter",
      block(() => "redis"),
    );
    await rbFRequire(
      { ...BUILT_IN_ADAPTERS, ...SubscriptionAdapter.loadPath },
      `action_cable/subscription_adapter/${adapter}`,
    ).catch((e: unknown) => {
      if (!(e instanceof LoadError)) throw e;
    });
  }
}
