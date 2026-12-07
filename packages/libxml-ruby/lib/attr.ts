import type { XmlAttribute } from "libxml2-wasm";

export class Attr {
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-invented-leading-underscore
   */
  private readonly _xattr: XmlAttribute;

  constructor(xattr: XmlAttribute) {
    this._xattr = xattr;
  }

  get name(): string {
    return this._xattr.name;
  }

  get value(): string {
    return this._xattr.value;
  }
}
