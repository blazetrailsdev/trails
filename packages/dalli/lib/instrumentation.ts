import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Dalli } from "./dalli.js";
import { VERSION } from "./version.js";

interface Span {
  setAttribute(key: string, value: unknown): unknown;
  setAttributes(attrs: { [key: string]: unknown }): unknown;
  recordException(exception: Error): void;
  setStatus(status: { code: number; message?: string }): unknown;
  end(): void;
}

interface Tracer {
  startActiveSpan<T>(
    name: string,
    options: { attributes: { [key: string]: unknown }; kind: number },
    block: (span: Span) => T,
  ): T;
}

interface OpenTelemetryApi {
  trace: { getTracer(name: string, version: string): Tracer };
}

const CLIENT = 2;
const ERROR = 2;

const openTelemetry = await import("@opentelemetry/api").catch((error: Error) => {
  if (error.message.includes("@opentelemetry/api")) return null;
  throw error;
});
if (openTelemetry !== null) constSet(TopLevel, "OpenTelemetry", openTelemetry);

function _inSpan<T>(
  tracer: Tracer,
  name: string,
  attributes: { [key: string]: unknown },
  block: (span: Span) => T,
): T {
  return tracer.startActiveSpan(name, { attributes, kind: CLIENT }, (span) => {
    const fail = (e: unknown): never => {
      span.recordException(e as Error);
      const message = `Unhandled exception of type: ${rbObjClassname(e)}`;
      span.setStatus({ code: ERROR, message });
      throw e;
    };
    return rbEnsure(
      () => {
        try {
          const result = block(span);
          return result instanceof Promise ? (result.catch(fail) as T) : result;
        } catch (e) {
          return fail(e);
        }
      },
      () => span.end(),
    );
  });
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
      openTelemetry !== undefined ? openTelemetry.trace.getTracer("dalli", VERSION) : null);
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

    const attrs = { ...this.DEFAULT_ATTRIBUTES, ...attributes };
    return _inSpan(this.tracer()!, name, attrs, (_span) => block());
  }

  static traceWithResult<T>(
    name: string,
    attributes: { [key: string]: unknown } = {},
    block: (span: Span | null) => T,
  ): T {
    if (!this.isEnabled()) return block(null);

    const attrs = { ...this.DEFAULT_ATTRIBUTES, ...attributes };
    return _inSpan(this.tracer()!, name, attrs, block);
  }
}

Dalli.Instrumentation = Instrumentation;
