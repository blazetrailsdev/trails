import { ActionView, Tags } from "../../namespaces.js";
import { TextField } from "./text-field.js";

export class HiddenField extends TextField {
  override render(): unknown {
    if (!ActionView.Base.removeHiddenFieldAutocomplete) {
      this._options = { autocomplete: "off", ...this._options };
    }
    return super.render();
  }
}

Tags.HiddenField = HiddenField;
