import { include } from "@blazetrails/activesupport";
import { QRCode } from "../qrcode/qrcode.js";

export interface AnsiOptions {
  light?: string;
  dark?: string;
  fillCharacter?: string;
  quietZoneSize?: number;
}

export const ANSI = {
  asAnsi(this: QRCode, options: AnsiOptions = {}): string {
    options = {
      light: "\x1b[47m",
      dark: "\x1b[40m",
      fillCharacter: "  ",
      quietZoneSize: 4,
      ...options,
    };

    const normal = "\x1b[m\n";
    const light = options.light!;
    const dark = options.dark!;
    const fillCharacter = options.fillCharacter!;
    const quietZoneSize = options.quietZoneSize!;
    const output: string[] = [];

    this.qrcode.modules.forEach((_, c) => {
      let row = light + fillCharacter.repeat(quietZoneSize);
      let previousDark = false;

      this.qrcode.modules.forEach((_, r) => {
        if (this.qrcode.isChecked(c, r)) {
          if (previousDark !== true) {
            row += dark;
            previousDark = true;
          }
        } else if (previousDark !== false) {
          row += light;
          previousDark = false;
        }

        row += fillCharacter;
      });

      if (previousDark !== false) {
        row += light;
      }
      row += fillCharacter.repeat(quietZoneSize);

      row += normal;

      output.push(row);
    });

    const width = output[0].split(fillCharacter).length - 1;

    const quietRow = light + fillCharacter.repeat(width) + normal;
    const quietRows = quietRow.repeat(quietZoneSize);

    return quietRows + output.join("") + quietRows;
  },
};

include(QRCode, ANSI);
