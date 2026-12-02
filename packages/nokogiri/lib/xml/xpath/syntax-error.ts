import { constSet } from "@blazetrails/ruby-compat/include";
import { XPath } from "../../namespaces.js";
import { SyntaxError as XmlSyntaxError } from "../syntax-error.js";

export class SyntaxError extends XmlSyntaxError {
  override toString(): string {
    return [super.toString().replace(/\r\n$|[\r\n]$/, ""), this.str1]
      .filter((s) => s != null)
      .join(": ");
  }
}

constSet(XPath, "SyntaxError", SyntaxError);
