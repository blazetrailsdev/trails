import { isPlainObject } from "@blazetrails/activesupport/hash-utils";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { RQRCodeCore } from "../namespaces.js";
import { QRAlphanumeric } from "./qr-alphanumeric.js";
import { QRBitBuffer } from "./qr-bit-buffer.js";
import { QRMulti } from "./qr-multi.js";
import { QRNumeric } from "./qr-numeric.js";
import { QRPolynomial } from "./qr-polynomial.js";
import { QRRSBlock } from "./qr-rs-block.js";
import { QRSegment } from "./qr-segment.js";
import type { QR8bitByte } from "./qr-8bit-byte.js";

export const QRMODE = Object.freeze({
  modeNumber: 1 << 0,
  modeAlphaNumk: 1 << 1,
  mode8bitByte: 1 << 2,
});

export const QRMODE_NAME = Object.freeze({
  number: "modeNumber",
  alphanumeric: "modeAlphaNumk",
  byte8bit: "mode8bitByte",
  multi: "modeMulti",
} as const);

export type QRModeName = (typeof QRMODE_NAME)[keyof typeof QRMODE_NAME];

export const QRERRORCORRECTLEVEL = Object.freeze({
  l: 1,
  m: 0,
  q: 3,
  h: 2,
});

export type QRErrorCorrectLevel = keyof typeof QRERRORCORRECTLEVEL;

export const QRMASKPATTERN = Object.freeze({
  pattern000: 0,
  pattern001: 1,
  pattern010: 2,
  pattern011: 3,
  pattern100: 4,
  pattern101: 5,
  pattern110: 6,
  pattern111: 7,
});

export const QRMASKCOMPUTATIONS: readonly ((i: number, j: number) => boolean)[] = Object.freeze([
  (i: number, j: number) => (i + j) % 2 === 0,
  (i: number, _j: number) => i % 2 === 0,
  (_i: number, j: number) => j % 3 === 0,
  (i: number, j: number) => (i + j) % 3 === 0,
  (i: number, j: number) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i: number, j: number) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i: number, j: number) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i: number, j: number) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
]);

export const QRPOSITIONPATTERNLENGTH = (7 + 1) * 2 + 1;
export const QRFORMATINFOLENGTH = 15;

export const QRMAXBITS: Readonly<Record<QRErrorCorrectLevel, readonly number[]>> = Object.freeze({
  l: [
    152, 272, 440, 640, 864, 1088, 1248, 1552, 1856, 2192, 2592, 2960, 3424, 3688, 4184, 4712, 5176,
    5768, 6360, 6888, 7456, 8048, 8752, 9392, 10208, 10960, 11744, 12248, 13048, 13880, 14744,
    15640, 16568, 17528, 18448, 19472, 20528, 21616, 22496, 23648,
  ],
  m: [
    128, 224, 352, 512, 688, 864, 992, 1232, 1456, 1728, 2032, 2320, 2672, 2920, 3320, 3624, 4056,
    4504, 5016, 5352, 5712, 6256, 6880, 7312, 8000, 8496, 9024, 9544, 10136, 10984, 11640, 12328,
    13048, 13800, 14496, 15312, 15936, 16816, 17728, 18672,
  ],
  q: [
    104, 176, 272, 384, 496, 608, 704, 880, 1056, 1232, 1440, 1648, 1952, 2088, 2360, 2600, 2936,
    3176, 3560, 3880, 4096, 4544, 4912, 5312, 5744, 6032, 6464, 6968, 7288, 7880, 8264, 8920, 9368,
    9848, 10288, 10832, 11408, 12016, 12656, 13328,
  ],
  h: [
    72, 128, 208, 288, 368, 480, 528, 688, 800, 976, 1120, 1264, 1440, 1576, 1784, 2024, 2264, 2504,
    2728, 3080, 3248, 3536, 3712, 4112, 4304, 4768, 5024, 5288, 5608, 5960, 6344, 6760, 7208, 7688,
    7888, 8432, 8768, 9136, 9776, 10208,
  ],
});

export class QRCodeArgumentError extends ArgumentError {}

export class QRCodeRunTimeError extends RuntimeError {}

export interface QRCodeOptions {
  level?: string | null;
  maxSize?: number | null;
  mode?: string | null;
  size?: number | null;
}

type SegmentHash = { data: string; mode: string | null };
type Writer = QRNumeric | QRAlphanumeric | QRMulti | QR8bitByte;

export class QRCode {
  modules: (boolean | null)[][];
  readonly moduleCount: number;
  readonly version: number;

  private _data: QRSegment | QRSegment[];
  private _errorCorrectLevel: number | null;
  private _dataList: Writer;
  private _dataCache: (number | null)[] | null;
  private _commonPatterns!: (boolean | null)[][];

  /** @missingRailsName data — PERMANENT */
  constructor(data: string | QRSegment | SegmentHash[], ...args: unknown[]) {
    const options = this.extractOptionsBang(args);

    const level = String(options.level ?? "h");
    const maxSize = options.maxSize ?? RQRCodeCore.QRUtil.maxSize();

    if (typeof data === "string") {
      this._data = new QRSegment({ data, mode: options.mode });
    } else if (Array.isArray(data)) {
      if (
        !data.every(
          (seg) => isPlainObject(seg) && ["data", "mode"].every((s) => Object.hasOwn(seg, s)),
        )
      ) {
        throw new QRCodeArgumentError("Array must contain Hashes with :data and :mode keys");
      }
      this._data = data.map((seg) => new QRSegment(seg));
    } else if (data instanceof QRSegment) {
      this._data = data;
    } else {
      throw new QRCodeArgumentError("data must be a String, QRSegment, or an Array");
    }
    this._errorCorrectLevel = Object.hasOwn(QRERRORCORRECTLEVEL, level)
      ? QRERRORCORRECTLEVEL[level as QRErrorCorrectLevel]
      : null;

    if (this._errorCorrectLevel == null) {
      throw new QRCodeArgumentError(`Unknown error correction level \`:${level}\``);
    }

    const size = options.size ?? this.minimumVersion({ limit: maxSize });

    if (size > maxSize) {
      throw new QRCodeArgumentError(
        `Given size greater than maximum possible size of ${RQRCodeCore.QRUtil.maxSize()}`,
      );
    }

    this.version = size;
    this.moduleCount = this.version * 4 + QRPOSITIONPATTERNLENGTH;
    this.modules = new Array(this.moduleCount).fill(null);
    this._dataList = this.isMultiSegment()
      ? new QRMulti(this._data as QRSegment[])
      : (this._data as QRSegment).writer();
    this._dataCache = null;
    this.make();
  }

  isChecked(row: number, col: number): boolean | null {
    if (!(row >= 0 && row <= this.moduleCount - 1) || !(col >= 0 && col <= this.moduleCount - 1)) {
      throw new QRCodeRunTimeError(`Invalid row/column pair: ${row}, ${col}`);
    }
    return this.modules[row][col];
  }

  isDark(row: number, col: number): boolean | null {
    return this.isChecked(row, col);
  }

  toString(...args: unknown[]): string {
    const options = this.extractOptionsBang(args) as {
      dark?: string;
      light?: string;
      quietZoneSize?: number;
    };
    const dark = options.dark ?? "x";
    const light = options.light ?? " ";
    const quietZoneSize = options.quietZoneSize ?? 0;

    const rows: string[] = [];

    this.modules.forEach((row) => {
      let cols = light.repeat(quietZoneSize);
      row.forEach((col) => {
        cols += col ? dark : light;
      });
      rows.push(cols);
    });

    for (let i = 0; i < quietZoneSize; i++) {
      rows.unshift(light.repeat(Math.floor(rows[0].length / light.length)));
      rows.push(light.repeat(Math.floor(rows[0].length / light.length)));
    }
    return rows.join("\n");
  }

  inspect(): string {
    return `QRCodeCore: @data='${this._data}', @error_correct_level=${this._errorCorrectLevel}, @version=${this.version}, @module_count=${this.moduleCount}`;
  }

  errorCorrectionLevel(): QRErrorCorrectLevel {
    return (Object.keys(QRERRORCORRECTLEVEL) as QRErrorCorrectLevel[]).find(
      (k) => QRERRORCORRECTLEVEL[k] === this._errorCorrectLevel,
    )!;
  }

  isMultiSegment(): boolean {
    return Array.isArray(this._data);
  }

  mode(): "modeNumber" | "modeAlphaNumk" | "mode8bitByte" {
    if (this._dataList instanceof QRNumeric) {
      return "modeNumber";
    } else if (this._dataList instanceof QRAlphanumeric) {
      return "modeAlphaNumk";
    } else {
      return "mode8bitByte";
    }
  }

  /** @internal */
  protected make(): void {
    this.prepareCommonPatterns();
    this.makeImpl(false, this.getBestMaskPattern());
  }

  private prepareCommonPatterns(): void {
    this.modules = this.modules.map(() => new Array<boolean | null>(this.moduleCount).fill(null));

    this.placePositionProbePattern(0, 0);
    this.placePositionProbePattern(this.moduleCount - 7, 0);
    this.placePositionProbePattern(0, this.moduleCount - 7);
    this.placePositionAdjustPattern();
    this.placeTimingPattern();

    this._commonPatterns = this.modules.map((row) => [...row]);
  }

  /**
   * @missingRailsName dataList — PERMANENT
   * @missingRailsName errorCorrectLevel — PERMANENT
   * @missingRailsName dataCache — PERMANENT
   */
  private makeImpl(test: boolean, maskPattern: number): void {
    this.modules = this._commonPatterns.map((row) => [...row]);

    this.placeFormatInfo(test, maskPattern);
    if (this.version >= 7) this.placeVersionInfo(test);

    if (this._dataCache == null) {
      this._dataCache = QRCode.createData(this.version, this._errorCorrectLevel!, this._dataList);
    }

    this.mapData(this._dataCache, maskPattern);
  }

  private placePositionProbePattern(row: number, col: number): void {
    for (let r = -1; r <= 7; r++) {
      if (!(row + r >= 0 && row + r <= this.moduleCount - 1)) continue;

      for (let c = -1; c <= 7; c++) {
        if (!(col + c >= 0 && col + c <= this.moduleCount - 1)) continue;

        const isVertLine = r >= 0 && r <= 6 && (c === 0 || c === 6);
        const isHorizLine = c >= 0 && c <= 6 && (r === 0 || r === 6);
        const isSquare = r >= 2 && r <= 4 && c >= 2 && c <= 4;

        const isPartOfProbe = isVertLine || isHorizLine || isSquare;
        this.modules[row + r][col + c] = isPartOfProbe;
      }
    }
  }

  private getBestMaskPattern(): number {
    let minLostPoint = 0;
    let pattern = 0;

    for (let i = 0; i < 8; i++) {
      this.makeImpl(true, i);
      const lostPoint = RQRCodeCore.QRUtil.getLostPoints(this.modules);

      if (i === 0 || minLostPoint > lostPoint) {
        minLostPoint = lostPoint;
        pattern = i;
      }
    }
    return pattern;
  }

  private placeTimingPattern(): void {
    for (let i = 8; i < this.moduleCount - 8; i++) {
      this.modules[i][6] = this.modules[6][i] = i % 2 === 0;
    }
  }

  private placePositionAdjustPattern(): void {
    const positions = RQRCodeCore.QRUtil.getPatternPositions(this.version);

    for (const row of positions) {
      for (const col of positions) {
        if (this.modules[row][col] != null) continue;

        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const isPartOfPattern = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
            this.modules[row + r][col + c] = isPartOfPattern;
          }
        }
      }
    }
  }

  private placeVersionInfo(test: boolean): void {
    const bits = RQRCodeCore.QRUtil.getBchVersion(this.version);

    for (let i = 0; i < 18; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;
      this.modules[Math.floor(i / 3)][(i % 3) + this.moduleCount - 8 - 3] = mod;
      this.modules[(i % 3) + this.moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
    }
  }

  private placeFormatInfo(test: boolean, maskPattern: number): void {
    const data = (this._errorCorrectLevel! << 3) | maskPattern;
    const bits = RQRCodeCore.QRUtil.getBchFormatInfo(data);

    for (let i = 0; i < QRFORMATINFOLENGTH; i++) {
      const mod = !test && ((bits >> i) & 1) === 1;

      let row: number;
      if (i < 6) {
        row = i;
      } else if (i < 8) {
        row = i + 1;
      } else {
        row = this.moduleCount - 15 + i;
      }
      this.modules[row][8] = mod;

      let col: number;
      if (i < 8) {
        col = this.moduleCount - i - 1;
      } else if (i < 9) {
        col = 15 - i - 1 + 1;
      } else {
        col = 15 - i - 1;
      }
      this.modules[8][col] = mod;
    }

    this.modules[this.moduleCount - 8][8] = !test;
  }

  private mapData(data: (number | null)[], maskPattern: number): void {
    let inc = -1;
    let row = this.moduleCount - 1;
    let bitIndex = 7;
    let byteIndex = 0;

    for (let step = this.moduleCount - 1; step >= 1; step -= 2) {
      let col = step;
      if (col <= 6) col -= 1;

      for (;;) {
        for (let c = 0; c < 2; c++) {
          if (this.modules[row][col - c] == null) {
            let dark = false;
            if (byteIndex < data.length && data[byteIndex] != null) {
              dark = (RQRCodeCore.QRUtil.rszf(data[byteIndex]!, bitIndex) & 1) === 1;
            }
            const mask = RQRCodeCore.QRUtil.getMask(maskPattern, row, col - c);
            if (mask) dark = !dark;
            this.modules[row][col - c] = dark;
            bitIndex -= 1;

            if (bitIndex === -1) {
              byteIndex += 1;
              bitIndex = 7;
            }
          }
        }

        row += inc;

        if (row < 0 || this.moduleCount <= row) {
          row -= inc;
          inc = -inc;
          break;
        }
      }
    }
  }

  private minimumVersion({
    limit = RQRCodeCore.QRUtil.maxSize(),
    version = 1,
  }: { limit?: number; version?: number } = {}): number {
    if (version > limit) {
      throw new QRCodeRunTimeError(`Data length exceed maximum capacity of version ${limit}`);
    }

    const maxSizeBits = QRMAXBITS[this.errorCorrectionLevel()][version - 1];

    const sizeBits = this.isMultiSegment()
      ? (this._data as QRSegment[]).reduce((sum, seg) => sum + seg.size(version), 0)
      : (this._data as QRSegment).size(version);

    if (sizeBits < maxSizeBits) return version;

    return this.minimumVersion({ limit, version: version + 1 });
  }

  private extractOptionsBang(arr: unknown[]): QRCodeOptions {
    return isPlainObject(arr.at(-1)) ? (arr.pop() as QRCodeOptions) : {};
  }

  /** @internal */
  static countMaxDataBits(rsBlocks: QRRSBlock[]): number {
    const maxDataBytes = rsBlocks.reduce((sum, rsBlock) => sum + rsBlock.dataCount, 0);

    return maxDataBytes * 8;
  }

  /** @internal */
  static createData(
    version: number,
    errorCorrectLevel: number,
    dataList: Writer,
  ): (number | null)[] {
    const rsBlocks = QRRSBlock.getRsBlocks(version, errorCorrectLevel);
    const maxDataBits = QRCode.countMaxDataBits(rsBlocks);
    const buffer = new QRBitBuffer(version);

    dataList.write(buffer);
    buffer.endOfMessage(maxDataBits);

    if (buffer.getLengthInBits() > maxDataBits) {
      throw new QRCodeRunTimeError(
        `code length overflow. (${buffer.getLengthInBits()}>${maxDataBits}). (Try a larger size!)`,
      );
    }

    buffer.padUntil(maxDataBits);

    return QRCode.createBytes(buffer, rsBlocks);
  }

  /**
   * @internal
   * @missingRailsName size — PERMANENT
   */
  static createBytes(buffer: QRBitBuffer, rsBlocks: QRRSBlock[]): (number | null)[] {
    let offset = 0;
    let maxDcCount = 0;
    let maxEcCount = 0;
    const dcdata: (number | null)[][] = new Array(rsBlocks.length);
    const ecdata: (number | null)[][] = new Array(rsBlocks.length);

    rsBlocks.forEach((rsBlock, r) => {
      const dcCount = rsBlock.dataCount;
      const ecCount = rsBlock.totalCount - dcCount;
      maxDcCount = Math.max(maxDcCount, dcCount);
      maxEcCount = Math.max(maxEcCount, ecCount);

      const dcdataBlock = new Array<number | null>(dcCount).fill(null);
      for (let i = 0; i < dcdataBlock.length; i++) {
        dcdataBlock[i] = 0xff & buffer.buffer[i + offset];
      }
      dcdata[r] = dcdataBlock;

      offset += dcCount;
      const rsPoly = RQRCodeCore.QRUtil.getErrorCorrectPolynomial(ecCount);
      const rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);
      const modPoly = rawPoly.mod(rsPoly);

      const ecdataBlock = new Array<number | null>(rsPoly.getLength() - 1).fill(null);
      for (let i = 0; i < ecdataBlock.length; i++) {
        const modIndex = i + modPoly.getLength() - ecdataBlock.length;
        ecdataBlock[i] = modIndex >= 0 ? modPoly.get(modIndex) : 0;
      }
      ecdata[r] = ecdataBlock;
    });

    const totalCodeCount = rsBlocks.reduce((sum, rsBlock) => sum + rsBlock.totalCount, 0);

    const data = new Array<number | null>(totalCodeCount).fill(null);
    let index = 0;

    for (let i = 0; i < maxDcCount; i++) {
      for (let r = 0; r < rsBlocks.length; r++) {
        if (i < dcdata[r].length) {
          data[index] = dcdata[r][i];
          index += 1;
        }
      }
    }

    for (let i = 0; i < maxEcCount; i++) {
      for (let r = 0; r < rsBlocks.length; r++) {
        if (i < ecdata[r].length) {
          data[index] = ecdata[r][i];
          index += 1;
        }
      }
    }

    return data;
  }
}
