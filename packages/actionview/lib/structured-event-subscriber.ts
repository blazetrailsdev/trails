import {
  ActiveSupport,
  Notifications,
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
  trailsRoot as appTrailsRoot,
} from "@blazetrails/activesupport";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { round } from "@blazetrails/ruby-compat/numeric";
import { rtest } from "@blazetrails/ruby-compat/object";

interface UtilsHost {
  /** @internal */
  _root: string | null;
  trailsRoot(): string | null;
}

/** @internal */
function fromTrailsRoot(this: UtilsHost, string: unknown): string | null {
  if (!rtest(string)) return null;

  string = (string as string).replace(`${this.trailsRoot() ?? ""}/`, "");
  string = (string as string).replace(StructuredEventSubscriber.VIEWS_PATTERN, "");
  return string as string;
}

export function trailsRoot(this: UtilsHost): string | null {
  return (this._root ??= appTrailsRoot());
}

const Utils = { fromTrailsRoot, trailsRoot };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Start extends Included<typeof Utils> {}

export class Start {
  static {
    include(this, Utils);
  }

  /** @internal */
  _root: string | null = null;

  start(name: string, _id: unknown, payload: Record<string, unknown>): void {
    ActiveSupport.eventReporter.debug("action_view.render_start", {
      isLayout: name === "render_layout.action_view",
      identifier: this.fromTrailsRoot(payload.identifier),
      layout: this.fromTrailsRoot(payload.layout),
    });
  }

  finish(_name: string, _id: unknown, _payload: Record<string, unknown>): void {}
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface StructuredEventSubscriber extends Included<typeof Utils> {}

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  static readonly VIEWS_PATTERN = /^app\/views\//m;

  static {
    include(this, Utils);
  }

  /** @internal */
  _root: string | null;

  constructor() {
    super();
    this._root = null;
  }

  renderTemplate(event: Event): void {
    this.emitDebugEvent("action_view.render_template", {
      identifier: this.fromTrailsRoot(event.payload.identifier),
      layout: this.fromTrailsRoot(event.payload.layout),
      durationMs: round(event.duration, 2),
      gcMs: round(event.gcTime, 2),
    });
  }

  static {
    this.debugOnly("render_template");
  }

  renderPartial(event: Event): void {
    this.emitDebugEvent("action_view.render_partial", {
      identifier: this.fromTrailsRoot(event.payload.identifier),
      layout: this.fromTrailsRoot(event.payload.layout),
      durationMs: round(event.duration, 2),
      gcMs: round(event.gcTime, 2),
      cacheHit: event.payload.cache_hit,
    });
  }

  static {
    this.debugOnly("render_partial");
  }

  renderLayout(event: Event): void {
    this.emitEvent("action_view.render_layout", {
      identifier: this.fromTrailsRoot(event.payload.identifier),
      durationMs: round(event.duration, 2),
      gcMs: round(event.gcTime, 2),
    });
  }

  static {
    this.debugOnly("render_layout");
  }

  renderCollection(event: Event): void {
    this.emitDebugEvent("action_view.render_collection", {
      identifier: this.fromTrailsRoot(
        rtest(event.payload.identifier) ? event.payload.identifier : "templates",
      ),
      layout: this.fromTrailsRoot(event.payload.layout),
      durationMs: round(event.duration, 2),
      gcMs: round(event.gcTime, 2),
      cacheHits: event.payload.cache_hits,
      count: event.payload.count,
    });
  }

  static {
    this.debugOnly("render_collection");
  }

  static override attachTo(
    ...args: Parameters<typeof BaseStructuredEventSubscriber.attachTo>
  ): string[] {
    Notifications.subscribe("render_template.action_view", new Start());
    Notifications.subscribe("render_layout.action_view", new Start());

    return super.attachTo(...args);
  }
}

StructuredEventSubscriber.attachTo("action_view");
