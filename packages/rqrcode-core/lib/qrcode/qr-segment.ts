import { RQRCodeCore } from "../namespaces.js";
import { QRMODE, QRMODE_NAME, type QRModeName } from "./qr-code.js";
import { QR8bitByte } from "./qr-8bit-byte.js";
import { QRAlphanumeric } from "./qr-alphanumeric.js";
import { QRMulti } from "./qr-multi.js";
import { QRNumeric } from "./qr-numeric.js";

export class QRSegment {
  readonly data: string | QRSegment[];
  readonly mode: QRModeName;

  constructor({ data, mode = null }: { data: string | QRSegment[]; mode?: string | null }) {
    this.data = data;
    let found: QRModeName | undefined =
      mode != null && Object.hasOwn(QRMODE_NAME, mode)
        ? QRMODE_NAME[mode as keyof typeof QRMODE_NAME]
        : undefined;

    found ??= QRNumeric.isValidData(this.data as string)
      ? QRMODE_NAME.number
      : QRAlphanumeric.isValidData(this.data as string)
        ? QRMODE_NAME.alphanumeric
        : QRMODE_NAME.byte8bit;
    this.mode = found;
  }

  size(version: number): number {
    return 4 + this.headerSize(version) + this.contentSize();
  }

  headerSize(version: number): number {
    return RQRCodeCore.QRUtil.getLengthInBits(QRMODE[this.mode as keyof typeof QRMODE], version);
  }

  contentSize(): number {
    let chunkSize!: number, bitLength!: number, extra!: number;
    switch (this.mode) {
      case "modeNumber":
        [chunkSize, bitLength, extra] = [
          3,
          QRNumeric.NUMBER_LENGTH[3],
          QRNumeric.NUMBER_LENGTH[this.dataLength() % 3] ?? 0,
        ];
        break;
      case "modeAlphaNumk":
        [chunkSize, bitLength, extra] = [2, 11, 6];
        break;
      case "mode8bitByte":
        [chunkSize, bitLength, extra] = [1, 8, 0];
        break;
    }

    return (
      Math.floor(this.dataLength() / chunkSize) * bitLength +
      (this.dataLength() % chunkSize === 0 ? 0 : extra)
    );
  }

  writer(): QRNumeric | QRAlphanumeric | QRMulti | QR8bitByte {
    switch (this.mode) {
      case "modeNumber":
        return new QRNumeric(this.data as string);
      case "modeAlphaNumk":
        return new QRAlphanumeric(this.data as string);
      case "modeMulti":
        return new QRMulti(this.data as QRSegment[]);
      default:
        return new QR8bitByte(this.data as string);
    }
  }

  private dataLength(): number {
    return new TextEncoder().encode(this.data as string).length;
  }
}
