import type { QRBitBuffer } from "./qr-bit-buffer.js";
import type { QRSegment } from "./qr-segment.js";

export class QRMulti {
  private _data: QRSegment[];

  constructor(data: QRSegment[]) {
    this._data = data;
  }

  write(buffer: QRBitBuffer): void {
    this._data.forEach((seg) => seg.writer().write(buffer));
  }
}
