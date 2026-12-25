import { TopLevel } from "@blazetrails/ruby-compat/object";

export { Configuration } from "./configuration.js";
export { DeliveryMethod, InvalidOption, type DeliveryMethodSettings } from "./delivery-method.js";
export { LetterOpener } from "./letter-opener.js";
export { Message, type MessageOptions } from "./message.js";

if (TopLevel.Trails != null && "Trailtie" in TopLevel.Trails) await import("./trailtie.js");
