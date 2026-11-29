import { XML } from "../namespaces.js";
import { Text } from "./text.js";

export class CDATA extends Text {
  override get name(): string {
    return "#cdata-section";
  }
}

XML.CDATA = CDATA;
