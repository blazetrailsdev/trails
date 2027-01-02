import { Set } from "@blazetrails/ruby-compat/set";
import type { Gate as FlipperGate } from "../../../gate.js";

export class Gate {
  static readonly JSON_ARRAY_TYPES: ReadonlySet<string> = new Set(["set"]).freeze();

  /** @internal */
  private _gate: FlipperGate;
  /** @internal */
  private _value: unknown;

  constructor(gate: FlipperGate, value: unknown = null) {
    this._gate = gate;
    this._value = value;
  }

  asJson({ excludeName = false }: { excludeName?: boolean } = {}): Record<string, unknown> {
    const asJson: Record<string, unknown> = {
      key: this._gate.key,
      value: this.valueAsJson(),
    };
    if (!excludeName) asJson["name"] = this._gate.name;
    return asJson;
  }

  /** @internal */
  private valueAsJson(): unknown {
    return Gate.JSON_ARRAY_TYPES.has(this._gate.dataType)
      ? [...((this._value ?? []) as Iterable<string>)]
      : this._value;
  }
}
