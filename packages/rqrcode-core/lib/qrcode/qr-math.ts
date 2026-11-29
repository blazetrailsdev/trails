import { QRCodeRunTimeError } from "./qr-code.js";

const expTable: number[] = new Array(256);
const logTable: number[] = new Array(256);

for (let i = 0; i < 8; i++) {
  expTable[i] = 1 << i;
}

for (let i = 8; i < 256; i++) {
  expTable[i] = expTable[i - 4] ^ expTable[i - 5] ^ expTable[i - 6] ^ expTable[i - 8];
}

for (let i = 0; i < 255; i++) {
  logTable[expTable[i]] = i;
}

export class QRMath {
  static readonly EXP_TABLE: readonly number[] = Object.freeze(expTable);
  static readonly LOG_TABLE: readonly number[] = Object.freeze(logTable);

  static glog(n: number): number {
    if (n < 1) throw new QRCodeRunTimeError(`glog(${n})`);
    return QRMath.LOG_TABLE[n];
  }

  static gexp(n: number): number {
    while (n < 0) {
      n += 255;
    }

    while (n >= 256) {
      n -= 255;
    }

    return QRMath.EXP_TABLE[n];
  }
}
