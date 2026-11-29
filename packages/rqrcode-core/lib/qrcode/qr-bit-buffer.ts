import { RQRCodeCore } from "../namespaces.js";
import { QRMODE } from "./qr-code.js";

export class QRBitBuffer {
  static readonly PAD0 = 0xec;
  static readonly PAD1 = 0x11;

  readonly buffer: number[];
  private _version: number;
  private _length: number;

  constructor(version: number) {
    this._version = version;
    this.buffer = [];
    this._length = 0;
  }

  get(index: number): boolean {
    const bufIndex = Math.floor(index / 8);
    return (RQRCodeCore.QRUtil.rszf(this.buffer[bufIndex], 7 - (index % 8)) & 1) === 1;
  }

  put(num: number, length: number): void {
    for (let i = 0; i < length; i++) {
      this.putBit((RQRCodeCore.QRUtil.rszf(num, length - i - 1) & 1) === 1);
    }
  }

  getLengthInBits(): number {
    return this._length;
  }

  putBit(bit: boolean): void {
    const bufIndex = Math.floor(this._length / 8);
    if (this.buffer.length <= bufIndex) {
      this.buffer.push(0);
    }

    if (bit) {
      this.buffer[bufIndex] |= RQRCodeCore.QRUtil.rszf(0x80, this._length % 8);
    }

    this._length += 1;
  }

  byteEncodingStart(length: number): void {
    this.put(QRMODE.mode8bitByte, 4);
    this.put(length, RQRCodeCore.QRUtil.getLengthInBits(QRMODE.mode8bitByte, this._version));
  }

  alphanumericEncodingStart(length: number): void {
    this.put(QRMODE.modeAlphaNumk, 4);
    this.put(length, RQRCodeCore.QRUtil.getLengthInBits(QRMODE.modeAlphaNumk, this._version));
  }

  numericEncodingStart(length: number): void {
    this.put(QRMODE.modeNumber, 4);
    this.put(length, RQRCodeCore.QRUtil.getLengthInBits(QRMODE.modeNumber, this._version));
  }

  padUntil(preferedSize: number): void {
    while (this.getLengthInBits() % 8 !== 0) {
      this.putBit(false);
    }

    while (this.getLengthInBits() < preferedSize) {
      this.put(QRBitBuffer.PAD0, 8);
      if (this.getLengthInBits() < preferedSize) this.put(QRBitBuffer.PAD1, 8);
    }
  }

  endOfMessage(maxDataBits: number): void {
    if (!(this.getLengthInBits() + 4 > maxDataBits)) this.put(0, 4);
  }
}
