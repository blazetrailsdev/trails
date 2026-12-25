import { urlEncode } from "@blazetrails/activesupport/core-ext/tse/util";
import { constSet } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class CSSHTTPRequest {
  static readonly PREFIX = "data:,";
  static readonly LENGTH = 2000 - CSSHTTPRequest.PREFIX.length;

  static encode(str: string): string {
    const quoted = urlEncode(str);
    let sliceNum = 0;
    let lastStart = 0;
    const chunks = Math.ceil(quoted.length / CSSHTTPRequest.LENGTH);
    let output = "";
    for (let n = 0; n < chunks; n++) {
      const finish = lastStart + CSSHTTPRequest.LENGTH;
      output += format(
        "#c%d{background:url(%s%s);}\n",
        sliceNum,
        CSSHTTPRequest.PREFIX,
        quoted.slice(lastStart, finish),
      );
      sliceNum += 1;
      lastStart = finish;
    }
    return output;
  }
}

constSet(TopLevel, "CSSHTTPRequest", CSSHTTPRequest);
