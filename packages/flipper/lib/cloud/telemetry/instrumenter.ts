import "../../constants.telemetry-instrumenter.generated.js";
import type { Instrumenter as FeatureInstrumenter } from "../../feature.js";
import type { CloudConfiguration } from "../telemetry.js";

export class Instrumenter {
  readonly instrumenter: FeatureInstrumenter;

  /** @internal */
  private _cloudConfiguration: CloudConfiguration;

  constructor(cloudConfiguration: CloudConfiguration, instrumenter: FeatureInstrumenter) {
    this.instrumenter = instrumenter;
    this._cloudConfiguration = cloudConfiguration;
  }

  async instrument<T>(
    name: string,
    payload: Record<string, unknown> = {},
    block?: (payload: Record<string, unknown>) => T | Promise<T>,
  ): Promise<T | null | void> {
    const returnValue = await this.instrumenter.instrument(name, payload, block);
    await this._cloudConfiguration.telemetry.record(name, payload);
    return returnValue;
  }
}
