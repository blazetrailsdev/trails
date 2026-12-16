import "./constants.rich-text.generated.js";
import { runLoadHooks } from "@blazetrails/activesupport";
import { ActiveStorage } from "@blazetrails/activestorage";
import { assigningSynchronously } from "@blazetrails/activemodel";
import { loadSerializedAttributes } from "@blazetrails/activerecord";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { uniq } from "@blazetrails/ruby-compat/array";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ActionText } from "./action-text.js";
import { Content } from "./content.js";
import { Record } from "./record.js";

export class RichText extends Record {
  declare name: string;
  declare body: Content | null;
  declare readonly bodyBeforeTypeCast: unknown;
  declare [assigningSynchronously]?: boolean;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _plainText?: [string | undefined, string];

  static {
    this.serialize("body", { coder: Content });

    this.belongsTo("record", { polymorphic: true, touch: true });

    (this as unknown as { hasManyAttached(name: string): void }).hasManyAttached("embeds");

    this.beforeValidation(async (record: RichText) => {
      if (record.body != null && record.body.isPresent()) {
        await (record as unknown as { setEmbeds(attachables: unknown): Promise<void> }).setEmbeds(
          uniq(
            (await record.body.attachables()).filter(
              (attachable) => attachable instanceof ActiveStorage.Blob!,
            ),
          ),
        );
      }
    });

    /** @inventedArm toPlainText — PERMANENT */
    this.beforeSave(async (record: RichText) => {
      if (record.body != null && record.body.isPresent()) await record.toPlainText();
    });
  }

  async setBody(body: unknown): Promise<void> {
    this.body = body as Content | null;
    await loadSerializedAttributes(this);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  "body="(body: unknown): Promise<void> | void {
    if (this[assigningSynchronously] === false) return this.setBody(body);
    this.body = body as Content | null;
  }

  override toString(): string {
    return this.body == null ? "" : (this.body.toString() as string);
  }

  isNil(): boolean {
    return this.body == null;
  }

  async toPlainText(): Promise<string> {
    const body = this.body;
    const plainText = String((await body?.toPlainText()) ?? "");
    this._plainText = [body?.toHtml(), plainText];
    return plainText;
  }

  async toTrixHtml(): Promise<string | undefined> {
    return this.body?.toTrixHtml();
  }

  isEmpty(): boolean {
    return this.loadedPlainText() === "";
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  loadedPlainText(): string {
    if (this.body == null) return "";
    if (this._plainText != null && this._plainText[0] === this.body.toHtml())
      return this._plainText[1];
    throw new RuntimeError("to_plain_text is not loaded; `await richText.toPlainText()` first.");
  }
}

RichText.prototype.isBlank = function (this: RichText) {
  return isBlank(this.loadedPlainText());
};
RichText.prototype.isPresent = function (this: RichText) {
  return isPresent(this.loadedPlainText());
};

ActionText.RichText = RichText;

runLoadHooks("action_text_rich_text", RichText);
