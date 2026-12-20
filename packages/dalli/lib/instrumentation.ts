import { classModule } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Dalli } from "./dalli.js";
import { VERSION } from "./version.js";

interface Span {
  setAttribute(key: string, value: unknown): unknown;
  addAttributes(attrs: { [key: string]: unknown }): unknown;
}

interface Tracer {
  inSpan<T>(
    name: string,
    options: { attributes: { [key: string]: unknown }; kind: string },
    block: (span: Span) => T,
  ): T;
}

interface OpenTelemetryApi {
  tracerProvider(): { tracer(name: string, version: string): Tracer };
}

export class Instrumentation {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly DEFAULT_ATTRIBUTES: Readonly<{ [key: string]: unknown }> = Object.freeze({
    "db.system.name": "memcached",
  });

  /** @internal */
  static _tracer: Tracer | null | undefined;

  static tracer(): Tracer | null {
    if (this._tracer !== undefined) return this._tracer;

    const openTelemetry = (TopLevel as { OpenTelemetry?: OpenTelemetryApi }).OpenTelemetry;
    return (this._tracer =
      openTelemetry !== undefined ? openTelemetry.tracerProvider().tracer("dalli", VERSION) : null);
  }

  static setTracer(tracer: Tracer | null): void {
    this._tracer = tracer;
  }

  static isEnabled(): boolean {
    return this.tracer() != null;
  }

  static disableBang(): null {
    return (this._tracer = null);
  }

  static trace<T>(name: string, attributes: { [key: string]: unknown } = {}, block: () => T): T {
    if (!this.isEnabled()) return block();

    return this.tracer()!.inSpan(
      name,
      { attributes: { ...this.DEFAULT_ATTRIBUTES, ...attributes }, kind: "client" },
      (_span) => block(),
    );
  }

  static traceWithResult<T>(
    name: string,
    attributes: { [key: string]: unknown } = {},
    block: (span: Span | null) => T,
  ): T {
    if (!this.isEnabled()) return block(null);

    return this.tracer()!.inSpan(
      name,
      { attributes: { ...this.DEFAULT_ATTRIBUTES, ...attributes }, kind: "client" },
      block,
    );
  }
}

Dalli.Instrumentation = Instrumentation;
