import { QRCodeArgumentError } from "./qr-code.js";
import type { QRBitBuffer } from "./qr-bit-buffer.js";

export const NUMERIC: readonly string[] = Object.freeze([
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
]);

export class QRNumeric {
  /** @internal */
  static readonly NUMBER_LENGTH: Readonly<Record<number, number>> = Object.freeze({
    3: 10,
    2: 7,
    1: 4,
  });

  private _data: string;

  constructor(data: string) {
    if (!QRNumeric.isValidData(data))
      throw new QRCodeArgumentError(`Not a numeric string \`${data}\``);

    this._data = data;
  }

  static isValidData(data: string): boolean {
    return [...data].every((c) => NUMERIC.includes(c));
  }

  write(buffer: QRBitBuffer): void {
    buffer.numericEncodingStart(this._data.length);

    for (let i = 0; i < this._data.length; i++) {
      if (i % 3 === 0) {
        const chars = this._data.slice(i, i + 3);
        const bitLength = this.getBitLength(chars.length);
        buffer.put(this.getCode(chars), bitLength);
      }
    }
  }

  private getBitLength(length: number): number {
    return QRNumeric.NUMBER_LENGTH[length];
  }

  private getCode(chars: string): number {
    return Number(chars);
  }
}
