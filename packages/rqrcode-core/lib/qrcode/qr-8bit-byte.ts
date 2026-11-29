import type { QRBitBuffer } from "./qr-bit-buffer.js";

export class QR8bitByte {
  private _data: string;

  constructor(data: string) {
    this._data = data;
  }

  write(buffer: QRBitBuffer): void {
    const bytes = new TextEncoder().encode(this._data);
    buffer.byteEncodingStart(bytes.length);

    for (const b of bytes) {
      buffer.put(b, 8);
    }
  }
}
