import { QRCodeArgumentError } from "./qr-code.js";
import type { QRBitBuffer } from "./qr-bit-buffer.js";

export const ALPHANUMERIC: readonly string[] = Object.freeze([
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
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
  " ",
  "$",
  "%",
  "*",
  "+",
  "-",
  ".",
  "/",
  ":",
]);

export class QRAlphanumeric {
  private _data: string;

  constructor(data: string) {
    if (!QRAlphanumeric.isValidData(data)) {
      throw new QRCodeArgumentError(`Not a alpha numeric uppercase string \`${data}\``);
    }

    this._data = data;
  }

  static isValidData(data: string): boolean {
    return [...data].every((c) => ALPHANUMERIC.includes(c));
  }

  write(buffer: QRBitBuffer): void {
    buffer.alphanumericEncodingStart(this._data.length);

    for (let i = 0; i < this._data.length; i++) {
      if (i % 2 === 0) {
        if (i === this._data.length - 1) {
          const value = ALPHANUMERIC.indexOf(this._data[i]);
          buffer.put(value, 6);
        } else {
          const value =
            ALPHANUMERIC.indexOf(this._data[i]) * 45 + ALPHANUMERIC.indexOf(this._data[i + 1]);
          buffer.put(value, 11);
        }
      }
    }
  }
}
