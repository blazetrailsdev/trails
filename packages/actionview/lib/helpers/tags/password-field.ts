import { Tags } from "../../namespaces.js";
import { TextField } from "./text-field.js";

export class PasswordField extends TextField {
  override render(): unknown {
    this.options = Object.assign({ value: null }, this.options);
    return super.render();
  }
}

Tags.PasswordField = PasswordField;
