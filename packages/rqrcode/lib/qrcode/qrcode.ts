import { QRCode as CoreQRCode } from "@blazetrails/rqrcode-core";

type CoreArgs = ConstructorParameters<typeof CoreQRCode>;

export class QRCode {
  readonly qrcode: CoreQRCode;

  constructor(string: CoreArgs[0], ...args: unknown[]) {
    this.qrcode = new CoreQRCode(string, ...args);
  }

  toString(...args: unknown[]): string {
    return this.qrcode.toString(...args);
  }

  get modules(): CoreQRCode["modules"] {
    return this.qrcode.modules;
  }
}
