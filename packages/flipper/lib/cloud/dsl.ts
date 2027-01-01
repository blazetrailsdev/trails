import "../constants.dsl.generated.js";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbInspect, rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import type { DSL as FlipperDSL } from "../dsl.js";
import { Flipper } from "../flipper.js";
import type { Configuration } from "./configuration.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the members `SimpleDelegator#method_missing` forwards.
export interface DSL extends FlipperDSL {}

export class DSL extends SimpleDelegator {
  readonly cloudConfiguration: Configuration;

  constructor(cloudConfiguration: Configuration) {
    super(
      Flipper.new(cloudConfiguration.adapter(), { instrumenter: cloudConfiguration.instrumenter }),
    );
    this.cloudConfiguration = cloudConfiguration;
  }

  async sync(kwargs: { cacheBust?: boolean } = {}): Promise<null> {
    return await this.cloudConfiguration.sync(kwargs);
  }

  get syncSecret(): string | false | null {
    return this.cloudConfiguration.syncSecret;
  }

  isPreload(): boolean {
    return !this.cloudConfiguration.isMemoryReads();
  }

  /** @noRailsEquivalent PERMANENT */
  set memoize(value: boolean) {
    (this.__getobj__() as FlipperDSL).memoize = value;
  }

  override inspect(): string {
    const inspectId = format("%x", rbObjId(this) * 2);
    return `#<${rbModName(this.constructor)}:0x${inspectId} @cloud_configuration=${rbInspect(this.cloudConfiguration)}, flipper=${rbInspect(this.__getobj__())}>`;
  }
}
