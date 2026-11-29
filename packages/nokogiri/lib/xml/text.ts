import { XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";

export class Text extends CharacterData {
  override get content(): string {
    return super.content;
  }

  override set content(string: unknown) {
    this.nativeContent = String(string);
  }
}

XML.Text = Text;
