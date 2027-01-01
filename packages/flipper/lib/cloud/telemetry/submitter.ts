import "../../constants.telemetry-submitter.generated.js";
import { Exception } from "@blazetrails/ruby-compat/exception";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import type { Net } from "@blazetrails/ruby-compat/net/protocol";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { Typecast } from "../../typecast.js";
import type { CloudConfiguration } from "../telemetry.js";
import { BackoffPolicy } from "./backoff-policy.js";
import type { Metric } from "./metric.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;

export class Error extends StandardError {
  readonly requestId: string;
  readonly response: HTTPResponse;

  constructor(requestId: string, response: HTTPResponse) {
    super(`Unexpected response code=${response.code} request_id=${requestId}`);
    this.requestId = requestId;
    this.response = response;
  }
}

export class Submitter {
  static readonly PATH = "/telemetry";
  static readonly SCHEMA_VERSION = "V1";
  static readonly GZIP_ENCODING = "gzip";

  static readonly Error: typeof Error = Error;

  readonly cloudConfiguration: CloudConfiguration;
  readonly requestId: string;
  readonly backoffPolicy: Pick<BackoffPolicy, "nextInterval" | "reset">;

  constructor(
    cloudConfiguration: CloudConfiguration,
    {
      backoffPolicy = null,
    }: { backoffPolicy?: Pick<BackoffPolicy, "nextInterval" | "reset"> | null } = {},
  ) {
    this.cloudConfiguration = cloudConfiguration;
    this.backoffPolicy = backoffPolicy ?? new BackoffPolicy();
    this.requestId = SecureRandom.uuid();
  }

  async call(
    drained: Hash<Metric, number>,
  ): Promise<[response: HTTPResponse | null, error: unknown] | null> {
    if (drained.size === 0) return null;
    const body = await this.toBody(drained);
    if (body == null || body.length === 0) return null;
    return await this.retryWithBackoff(5, async () => await this.submit(body));
  }

  /** @noRailsEquivalent PERMANENT */
  callSync(drained: Hash<Metric, number>, timeout: number): void {
    const rescue = (instrumented: unknown): void => {
      Promise.resolve(instrumented).catch((error: unknown) => {
        this.cloudConfiguration.log(`action=post_to_cloud error=${rbInspect(error)}`, {
          level: "error",
        });
      });
    };
    const body = this.toBody(drained);
    if (body instanceof Promise) return rescue(body);
    if (body == null) return;
    try {
      const client = this.cloudConfiguration.httpClient();
      client.addHeader("schema-version", Submitter.SCHEMA_VERSION);
      client.addHeader("content-encoding", Submitter.GZIP_ENCODING);
      const response = client.postSync(Submitter.PATH, body, timeout);
      const code = toI(response.code) as number;
      if (code < 200 || code === 429 || code >= 500) throw new Error(this.requestId, response);
    } catch (error) {
      rescue(
        this.cloudConfiguration.instrument(
          `telemetry_retry.${TopLevel.Flipper!.InstrumentationNamespace}`,
          { attempts_remaining: 0, exception: error },
        ),
      );
      this.cloudConfiguration.log(
        `action=post_to_cloud attempts_remaining=0 error=${rbInspect(error)}`,
        { level: "error" },
      );
    }
  }

  /** @internal */
  private toBody(drained: Hash<Metric, number>): Uint8Array | null | Promise<null> {
    try {
      const enabledMetrics = [...drained].map(([metric, value]) =>
        metric.asJson({ with: { value } }),
      );

      const json = Typecast.toJSON({
        request_id: this.requestId,
        enabled_metrics: enabledMetrics,
      });

      return Typecast.toGzip(json);
    } catch (exception) {
      if (exception instanceof Exception && !(exception instanceof StandardError)) throw exception;
      const instrumented = this.cloudConfiguration.instrument(
        `telemetry_error.${TopLevel.Flipper!.InstrumentationNamespace}`,
        { exception, request_id: this.requestId },
      );
      this.cloudConfiguration.log(
        `action=to_body request_id=${this.requestId} error=${rbInspect(exception)}`,
        { level: "error" },
      );
      return (async () => {
        await instrumented;
        return null;
      })();
    }
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private async retryWithBackoff(
    attempts: number,
    block: () => Promise<HTTPResponse>,
  ): Promise<[response: HTTPResponse | null, error: unknown]> {
    let result: HTTPResponse | null = null;
    let caughtException: unknown = null;
    let shouldRetry: boolean | null;
    const attemptsRemaining = attempts - 1;

    try {
      [result, shouldRetry] = [await block(), null];
      if (!shouldRetry) return [result, null];
    } catch (error) {
      if (Thread.current().toKill) throw error;
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      await this.cloudConfiguration.instrument(
        `telemetry_retry.${TopLevel.Flipper!.InstrumentationNamespace}`,
        { attempts_remaining: attemptsRemaining, exception: error },
      );
      this.cloudConfiguration.log(
        `action=post_to_cloud attempts_remaining=${attemptsRemaining} error=${rbInspect(error)}`,
        { level: "error" },
      );
      shouldRetry = true;
      caughtException = error;
    }

    if (shouldRetry && attemptsRemaining > 0) {
      await rbFSleep(this.backoffPolicy.nextInterval() / 1000);
      return await this.retryWithBackoff(attemptsRemaining, block);
    } else {
      return [result, caughtException];
    }
  }

  /** @internal */
  private async submit(body: Uint8Array): Promise<HTTPResponse> {
    const client = this.cloudConfiguration.httpClient();
    client.addHeader("schema-version", Submitter.SCHEMA_VERSION);
    client.addHeader("content-encoding", Submitter.GZIP_ENCODING);

    const response = await client.post(Submitter.PATH, body);
    const code = toI(response.code) as number;

    if (code < 200 || code === 429 || code >= 500) {
      throw new Error(this.requestId, response);
    }

    return response;
  }
}
