import { Tags } from "../../namespaces.js";
import { TextField } from "./text-field.js";

export class HiddenField extends TextField {
  override render(): unknown {
    this.options["autocomplete"] = "off";
    return super.render();
  }
}

Tags.HiddenField = HiddenField;
