import { QRCodeRunTimeError } from "./qr-code.js";
import { QRMath } from "./qr-math.js";

export class QRPolynomial {
  private _num: (number | null)[];

  constructor(num: (number | null)[], shift: number) {
    if (num.length === 0) throw new QRCodeRunTimeError(`${num.length}/${shift}`);
    let offset = 0;

    while (offset < num.length && num[offset] === 0) {
      offset += 1;
    }

    this._num = new Array<number | null>(num.length - offset + shift).fill(null);

    for (let i = 0; i < num.length - offset; i++) {
      this._num[i] = num[i + offset];
    }
  }

  get(index: number): number | null {
    return this._num[index] ?? null;
  }

  getLength(): number {
    return this._num.length;
  }

  multiply(e: QRPolynomial): QRPolynomial {
    const num = new Array<number | null>(this.getLength() + e.getLength() - 1).fill(null);

    for (let i = 0; i < this.getLength(); i++) {
      for (let j = 0; j < e.getLength(); j++) {
        const tmp = num[i + j] == null ? 0 : num[i + j]!;
        num[i + j] = tmp ^ QRMath.gexp(QRMath.glog(this.get(i)!) + QRMath.glog(e.get(j)!));
      }
    }

    return new QRPolynomial(num, 0);
  }

  mod(e: QRPolynomial): QRPolynomial {
    if (this.getLength() - e.getLength() < 0) {
      return this;
    }

    const ratio = QRMath.glog(this.get(0)!) - QRMath.glog(e.get(0)!);
    const num = new Array<number | null>(this.getLength()).fill(null);

    for (let i = 0; i < this.getLength(); i++) {
      num[i] = this.get(i);
    }

    for (let i = 0; i < e.getLength(); i++) {
      const tmp = num[i] == null ? 0 : num[i]!;
      num[i] = tmp ^ QRMath.gexp(QRMath.glog(e.get(i)!) + ratio);
    }

    return new QRPolynomial(num, 0).mod(e);
  }
}
