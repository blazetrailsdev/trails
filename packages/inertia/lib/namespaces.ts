import type { CacheStore, Deprecation } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Configuration } from "./configuration.js";
import type { Devtools } from "./devtools.js";
import type { LiveBroadcast } from "./live-broadcast.js";
import type { LiveStream } from "./live-stream.js";
import type { PropsResolver } from "./props-resolver.js";
import type { MetaTag } from "./meta-tag.js";
import type { MetaTagBuilder } from "./meta-tag-builder.js";
import type { Middleware } from "./middleware.js";
import type { Renderer } from "./renderer.js";
import type { SSR } from "./ssr.js";
import type { SSRRenderer } from "./ssr-renderer.js";
import type { Engine } from "./engine.js";
import type { LiveChannel } from "./app/channels/inertia-rails/live-channel.js";
import type { LiveBroadcastJob } from "./app/jobs/inertia-rails/live-broadcast-job.js";
import type { StaticController } from "./app/controllers/inertia-rails/static-controller.js";
import type { Testing } from "./testing.js";
import type { RSpec } from "./rspec.js";
import type { AssertionFactory, Helpers as MinitestHelpers } from "./minitest.js";
import type { always } from "./inertia-trails.js";
import type { ScrollMetadata } from "./scroll-metadata.js";

export interface InertiaRailsNamespace {
  name: string;
  VERSION: string;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _configuration?: Configuration;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _deprecator?: Deprecation;
  Configuration?: typeof Configuration;
  Devtools?: typeof Devtools;
  LiveBroadcast?: typeof LiveBroadcast;
  LiveStream?: typeof LiveStream;
  PropsResolver?: typeof PropsResolver;
  ScrollMetadata?: typeof ScrollMetadata;
  Engine?: typeof Engine;
  Testing?: typeof Testing;
  RSpec?: typeof RSpec;
  Minitest?: { AssertionFactory: typeof AssertionFactory; Helpers: typeof MinitestHelpers };
  LiveBroadcastJob?: typeof LiveBroadcastJob;
  LiveChannel?: typeof LiveChannel;
  MetaTag?: typeof MetaTag;
  MetaTagBuilder?: typeof MetaTagBuilder;
  Middleware?: typeof Middleware;
  Renderer?: typeof Renderer;
  SSR?: typeof SSR;
  SSRRenderer?: typeof SSRRenderer;
  StaticController?: typeof StaticController;
  always?: typeof always;
  configuration(): Configuration;
  cacheStore(): CacheStore;
  deprecator(): Deprecation;
}

export const InertiaRails = { name: "InertiaRails" } as InertiaRailsNamespace;

constSet(TopLevel, "InertiaRails", InertiaRails);
