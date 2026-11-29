import { include } from "@blazetrails/activesupport";
import { QRCode } from "../qrcode/qrcode.js";

export const HTML = {
  TABLE_OPEN: "<table>",
  TABLE_CLOSE: "</table>",
  TR_OPEN: "<tr>",
  TR_CLOSE: "</tr>",
  TD_BLACK: '<td class="black"></td>',
  TD_WHITE: '<td class="white"></td>',

  asHtml(this: QRCode): string {
    const qr = this.qrcode;
    const moduleCount = qr.moduleCount;

    let result = "";

    result += HTML.TABLE_OPEN;
    for (let rowIndex = 0; rowIndex < moduleCount; rowIndex++) {
      result += HTML.TR_OPEN;
      for (let colIndex = 0; colIndex < moduleCount; colIndex++) {
        result += qr.isChecked(rowIndex, colIndex) ? HTML.TD_BLACK : HTML.TD_WHITE;
      }
      result += HTML.TR_CLOSE;
    }
    result += HTML.TABLE_CLOSE;

    return result;
  },
};

include(QRCode, HTML);
