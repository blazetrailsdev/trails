import type { Feature as FlipperFeature } from "../../../feature.js";
import { Gate } from "./gate.js";

export class Feature {
  /** @internal */
  private _feature: FlipperFeature;

  constructor(feature: FlipperFeature) {
    this._feature = feature;
  }

  async asJson({
    excludeGates = false,
    excludeGateNames = false,
  }: { excludeGates?: boolean; excludeGateNames?: boolean } = {}): Promise<
    Record<string, unknown>
  > {
    const result: Record<string, unknown> = {
      key: this._feature.key,
      state: await this._feature.state(),
    };

    if (!excludeGates) {
      const gateValues = await this._feature.adapter.get(this._feature);
      result["gates"] = this._feature.gates.map((gate) =>
        new Gate(gate, gateValues[gate.key]).asJson({ excludeName: excludeGateNames }),
      );
    }

    return result;
  }
}
