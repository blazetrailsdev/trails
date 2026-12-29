import {
  LogSubscriber as BaseLogSubscriber,
  Notifications,
  NotificationEvent as Event,
  trailsRoot as appTrailsRoot,
} from "@blazetrails/activesupport";
import type { BroadcastLogger, Logger } from "@blazetrails/activesupport";
import { round } from "@blazetrails/ruby-compat/numeric";

import { Base } from "./base.js";

const VIEWS_PATTERN = /^app\/views\//;

/** @internal */
export interface UtilsHost {
  root: string | null;
}

/** @internal */
export function logger(): Logger | BroadcastLogger | null {
  return Base.logger as Logger | BroadcastLogger | null;
}

/** @internal */
export function fromTrailsRoot(this: UtilsHost, string: string): string {
  string = string.replace(trailsRoot.call(this), "");
  string = string.replace(VIEWS_PATTERN, "");
  return string;
}

/** @internal */
export function trailsRoot(this: UtilsHost): string {
  this.root ??= `${appTrailsRoot() ?? ""}/`;
  return this.root;
}

/** @internal */
export class Start implements UtilsHost {
  root: string | null = null;

  /** @internal */
  logger = logger;
  /** @internal */
  fromTrailsRoot = fromTrailsRoot;
  /** @internal */
  trailsRoot = trailsRoot;

  start(name: string, id: unknown, payload: Record<string, unknown>): void {
    if (!this.logger()) return;
    let qualifier: string | undefined;
    if (name === "render_template.action_view") {
      qualifier = "";
    } else if (name === "render_layout.action_view") {
      qualifier = "layout ";
    }

    if (qualifier === undefined) return;

    this.logger()!.debug(undefined, () => {
      let message = `  Rendering ${qualifier}${this.fromTrailsRoot(payload["identifier"] as string)}`;
      if (payload["layout"] != null && payload["layout"] !== false) {
        message += ` within ${this.fromTrailsRoot(payload["layout"] as string)}`;
      }
      return message;
    });
  }

  finish(_name: string, _id: unknown, _payload: Record<string, unknown>): void {}

  /** @internal */
  isSilenced(_: unknown): boolean {
    const l = this.logger();
    return l == null || !l.isDebug();
  }
}

export class LogSubscriber extends BaseLogSubscriber implements UtilsHost {
  root: string | null;

  /** @internal */
  fromTrailsRoot = fromTrailsRoot;
  /** @internal */
  trailsRoot = trailsRoot;

  constructor() {
    super();
    this.root = null;
  }

  override get logger(): Logger | BroadcastLogger | null {
    return logger();
  }

  renderTemplate(event: Event): void {
    this.info(undefined, () => {
      let message = `  Rendered ${this.fromTrailsRoot(event.payload["identifier"] as string)}`;
      if (event.payload["layout"] != null && event.payload["layout"] !== false) {
        message += ` within ${this.fromTrailsRoot(event.payload["layout"] as string)}`;
      }
      message += ` (Duration: ${round(event.duration, 1)}ms | GC: ${round(event.gcTime, 1)}ms)`;
      return message;
    });
  }

  static {
    this.subscribeLogLevel("render_template", "debug");
  }

  renderPartial(event: Event): void {
    this.debug(undefined, () => {
      let message = `  Rendered ${this.fromTrailsRoot(event.payload["identifier"] as string)}`;
      if (event.payload["layout"] != null && event.payload["layout"] !== false) {
        message += ` within ${this.fromTrailsRoot(event.payload["layout"] as string)}`;
      }
      message += ` (Duration: ${round(event.duration, 1)}ms | GC: ${round(event.gcTime, 1)}ms)`;
      if (event.payload["cache_hit"] != null) {
        message += ` ${this.cacheMessage(event.payload) ?? ""}`;
      }
      return message;
    });
  }

  static {
    this.subscribeLogLevel("render_partial", "debug");
  }

  renderLayout(event: Event): void {
    this.info(undefined, () => {
      let message = `  Rendered layout ${this.fromTrailsRoot(event.payload["identifier"] as string)}`;
      message += ` (Duration: ${round(event.duration, 1)}ms | GC: ${round(event.gcTime, 1)}ms)`;
      return message;
    });
  }

  static {
    this.subscribeLogLevel("render_layout", "info");
  }

  renderCollection(event: Event): void {
    const identifier =
      event.payload["identifier"] != null && event.payload["identifier"] !== false
        ? (event.payload["identifier"] as string)
        : "templates";

    this.debug(undefined, () => {
      let message = `  Rendered collection of ${this.fromTrailsRoot(identifier)}`;
      if (event.payload["layout"] != null && event.payload["layout"] !== false) {
        message += ` within ${this.fromTrailsRoot(event.payload["layout"] as string)}`;
      }
      message += ` ${this.renderCount(event.payload)} (Duration: ${round(event.duration, 1)}ms | GC: ${round(event.gcTime, 1)}ms)`;
      return message;
    });
  }

  static {
    this.subscribeLogLevel("render_collection", "debug");
  }

  static override attachTo(...args: Parameters<typeof BaseLogSubscriber.attachTo>): string[] {
    Notifications.subscribe("render_template.action_view", new Start());
    Notifications.subscribe("render_layout.action_view", new Start());

    return super.attachTo(...args);
  }

  /** @internal */
  renderCount(payload: Record<string, unknown>): string {
    if (payload["cache_hits"] != null && payload["cache_hits"] !== false) {
      return `[${payload["cache_hits"]} / ${payload["count"]} cache hits]`;
    } else {
      return `[${payload["count"]} times]`;
    }
  }

  /** @internal */
  cacheMessage(payload: Record<string, unknown>): string | undefined {
    switch (payload["cache_hit"]) {
      case "hit":
        return "[cache hit]";
      case "miss":
        return "[cache miss]";
    }
    return undefined;
  }
}

LogSubscriber.attachTo("action_view");
