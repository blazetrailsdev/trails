import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RQRCodeCore } from "../namespaces.js";
import { QRCodeRunTimeError, QRMASKCOMPUTATIONS, QRMODE } from "./qr-code.js";
import { QRMath } from "./qr-math.js";
import { QRPolynomial } from "./qr-polynomial.js";

type Modules = (boolean | null)[][];

export class QRUtil {
  static readonly PATTERN_POSITION_TABLE: readonly (readonly number[])[] = Object.freeze([
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
    [6, 26, 48, 70],
    [6, 26, 50, 74],
    [6, 30, 54, 78],
    [6, 30, 56, 82],
    [6, 30, 58, 86],
    [6, 34, 62, 90],
    [6, 28, 50, 72, 94],
    [6, 26, 50, 74, 98],
    [6, 30, 54, 78, 102],
    [6, 28, 54, 80, 106],
    [6, 32, 58, 84, 110],
    [6, 30, 58, 86, 114],
    [6, 34, 62, 90, 118],
    [6, 26, 50, 74, 98, 122],
    [6, 30, 54, 78, 102, 126],
    [6, 26, 52, 78, 104, 130],
    [6, 30, 56, 82, 108, 134],
    [6, 34, 60, 86, 112, 138],
    [6, 30, 58, 86, 114, 142],
    [6, 34, 62, 90, 118, 146],
    [6, 30, 54, 78, 102, 126, 150],
    [6, 24, 50, 76, 102, 128, 154],
    [6, 28, 54, 80, 106, 132, 158],
    [6, 32, 58, 84, 110, 136, 162],
    [6, 26, 54, 82, 110, 138, 166],
    [6, 30, 58, 86, 114, 142, 170],
  ]);

  static readonly G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
  static readonly G18 =
    (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
  static readonly G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

  static readonly DEMERIT_POINTS_1 = 3;
  static readonly DEMERIT_POINTS_2 = 3;
  static readonly DEMERIT_POINTS_3 = 40;
  static readonly DEMERIT_POINTS_4 = 10;

  static readonly BITS_FOR_MODE: Readonly<Record<number, readonly number[]>> = Object.freeze({
    [QRMODE.modeNumber]: [10, 12, 14],
    [QRMODE.modeAlphaNumk]: [9, 11, 13],
    [QRMODE.mode8bitByte]: [8, 16, 16],
  });

  static readonly ARCH_BITS: number =
    env.RQRCODE_CORE_ARCH_BITS != null ? parseInt(env.RQRCODE_CORE_ARCH_BITS, 10) || 0 : 64;

  static maxSize(): number {
    return QRUtil.PATTERN_POSITION_TABLE.length;
  }

  static getBchFormatInfo(data: number): number {
    let d = data << 10;
    while (QRUtil.getBchDigit(d) - QRUtil.getBchDigit(QRUtil.G15) >= 0) {
      d ^= QRUtil.G15 << (QRUtil.getBchDigit(d) - QRUtil.getBchDigit(QRUtil.G15));
    }
    return ((data << 10) | d) ^ QRUtil.G15_MASK;
  }

  static rszf(num: number, count: number): number {
    return Number((BigInt(num) >> BigInt(count)) & ((1n << BigInt(QRUtil.ARCH_BITS - count)) - 1n));
  }

  static getBchVersion(data: number): number {
    let d = data << 12;
    while (QRUtil.getBchDigit(d) - QRUtil.getBchDigit(QRUtil.G18) >= 0) {
      d ^= QRUtil.G18 << (QRUtil.getBchDigit(d) - QRUtil.getBchDigit(QRUtil.G18));
    }
    return (data << 12) | d;
  }

  static getBchDigit(data: number): number {
    let digit = 0;

    while (data !== 0) {
      digit += 1;
      data = QRUtil.rszf(data, 1);
    }

    return digit;
  }

  static getPatternPositions(version: number): readonly number[] {
    return QRUtil.PATTERN_POSITION_TABLE[version - 1];
  }

  static getMask(maskPattern: number, i: number, j: number): boolean {
    if (maskPattern > QRMASKCOMPUTATIONS.length) {
      throw new QRCodeRunTimeError(`bad mask_pattern: ${maskPattern}`);
    }

    return QRMASKCOMPUTATIONS[maskPattern](i, j);
  }

  static getErrorCorrectPolynomial(errorCorrectLength: number): QRPolynomial {
    let a = new QRPolynomial([1], 0);

    for (let i = 0; i < errorCorrectLength; i++) {
      a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0));
    }

    return a;
  }

  static getLengthInBits(mode: number, version: number): number {
    if (!Object.values(QRMODE).includes(mode))
      throw new QRCodeRunTimeError(`Unknown mode: ${mode}`);

    if (version > 40) throw new QRCodeRunTimeError(`Unknown version: ${version}`);

    let macroVersion!: number;
    if (version >= 1 && version <= 9) {
      macroVersion = 0;
    } else if (version <= 26) {
      macroVersion = 1;
    } else if (version <= 40) {
      macroVersion = 2;
    }

    return QRUtil.BITS_FOR_MODE[mode][macroVersion];
  }

  static getLostPoints(modules: Modules): number {
    let demeritPoints = 0;

    demeritPoints += QRUtil.demeritPoints1SameColor(modules);
    demeritPoints += QRUtil.demeritPoints2FullBlocks(modules);
    demeritPoints += QRUtil.demeritPoints3DangerousPatterns(modules);
    demeritPoints += QRUtil.demeritPoints4DarkRatio(modules);

    return demeritPoints;
  }

  static demeritPoints1SameColor(modules: Modules): number {
    let demeritPoints = 0;
    const moduleCount = modules.length;
    const maxIndex = moduleCount - 1;

    for (let row = 0; row < moduleCount; row++) {
      const modulesRow = modules[row];

      for (let col = 0; col < moduleCount; col++) {
        let sameCount = 0;
        const dark = modulesRow[col];

        if (row > 0) {
          const rowAbove = modules[row - 1];
          if (col > 0 && dark === rowAbove[col - 1]) sameCount += 1;
          if (dark === rowAbove[col]) sameCount += 1;
          if (col < maxIndex && dark === rowAbove[col + 1]) sameCount += 1;
        }

        if (col > 0 && dark === modulesRow[col - 1]) sameCount += 1;
        if (col < maxIndex && dark === modulesRow[col + 1]) sameCount += 1;

        if (row < maxIndex) {
          const rowBelow = modules[row + 1];
          if (col > 0 && dark === rowBelow[col - 1]) sameCount += 1;
          if (dark === rowBelow[col]) sameCount += 1;
          if (col < maxIndex && dark === rowBelow[col + 1]) sameCount += 1;
        }

        if (sameCount > 5) demeritPoints += QRUtil.DEMERIT_POINTS_1 + sameCount - 5;
      }
    }

    return demeritPoints;
  }

  static demeritPoints2FullBlocks(modules: Modules): number {
    let demeritPoints = 0;
    const moduleCount = modules.length;
    const maxRow = moduleCount - 1;

    for (let row = 0; row < maxRow; row++) {
      const rowCurr = modules[row];
      const rowNext = modules[row + 1];

      for (let col = 0; col < maxRow; col++) {
        const val = rowCurr[col];
        if (val === rowNext[col] && val === rowCurr[col + 1] && val === rowNext[col + 1]) {
          demeritPoints += QRUtil.DEMERIT_POINTS_2;
        }
      }
    }

    return demeritPoints;
  }

  static demeritPoints3DangerousPatterns(modules: Modules): number {
    let demeritPoints = 0;
    const moduleCount = modules.length;
    const patternLen = 7;
    const maxStart = moduleCount - patternLen + 1;

    for (const row of modules) {
      for (let col = 0; col < maxStart; col++) {
        if (
          row[col] &&
          !row[col + 1] &&
          row[col + 2] &&
          row[col + 3] &&
          row[col + 4] &&
          !row[col + 5] &&
          row[col + 6]
        ) {
          demeritPoints += QRUtil.DEMERIT_POINTS_3;
        }
      }
    }

    for (let col = 0; col < moduleCount; col++) {
      for (let row = 0; row < maxStart; row++) {
        if (
          modules[row][col] &&
          !modules[row + 1][col] &&
          modules[row + 2][col] &&
          modules[row + 3][col] &&
          modules[row + 4][col] &&
          !modules[row + 5][col] &&
          modules[row + 6][col]
        ) {
          demeritPoints += QRUtil.DEMERIT_POINTS_3;
        }
      }
    }

    return demeritPoints;
  }

  static demeritPoints4DarkRatio(modules: Modules): number {
    const darkCount = modules.reduce((sum, col) => sum + col.filter((m) => m === true).length, 0);

    const ratio = darkCount / (modules.length * modules.length);
    const ratioDelta = Math.abs(100 * ratio - 50) / 5;

    return ratioDelta * QRUtil.DEMERIT_POINTS_4;
  }
}

RQRCodeCore.QRUtil = QRUtil;
