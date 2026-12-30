import { constSet } from "@blazetrails/ruby-compat/include";
import { htmlSafe, isPresent } from "@blazetrails/activesupport";
import { LetterOpenerWeb } from "../../../letter-opener-web.js";
import { Letter } from "../../models/letter-opener-web/letter.js";
import { ApplicationController } from "./application-controller.js";

type Format = Record<string, (block: () => unknown) => void>;

export class LettersController extends ApplicationController {
  /** @noRailsEquivalent PERMANENT */
  declare letters: Letter[];
  /** @noRailsEquivalent PERMANENT */
  declare letter: Letter;

  static {
    constSet(LetterOpenerWeb, "LettersController", this);

    this.beforeAction(":checkStyle", { only: "show" });
    this.beforeAction(":loadLetter", { only: ["show", "attachment", "destroy"] });
  }

  async index(): Promise<void> {
    this.letters = await Letter.search();
  }

  async show(): Promise<void> {
    const style = this.params.get("style") as "plain" | "rich";
    const text = (await this.letter[`${style}Text`]())
      .replaceAll(
        '"plain.html"',
        () => `"${this.routes().letterPath({ id: this.letter.id, style: "plain" })}"`,
      )
      .replaceAll(
        '"rich.html"',
        () => `"${this.routes().letterPath({ id: this.letter.id, style: "rich" })}"`,
      );

    await this.render({ html: htmlSafe(text) });
  }

  async attachment(): Promise<void> {
    const filename = this.params.get("file") as string;
    const attachments = await this.letter.attachments();
    const file = Object.hasOwn(attachments, filename) ? attachments[filename] : null;

    if (!isPresent(file)) {
      return this.render({ plain: "Attachment not found!", status: 404 });
    }

    await this.sendFile(file!, { filename, disposition: "inline" });
  }

  async clear(): Promise<void> {
    await Letter.destroyAll();
    await this.redirectTo(this.routes().lettersPath());
  }

  async destroy(): Promise<void> {
    await this.letter.delete();
    await this.respondTo((format: Format) => {
      format.html(() => this.redirectTo(this.routes().lettersPath()));
      format.js(() => this.render({ js: `window.location='${this.routes().lettersPath()}'` }));
    });
  }

  /** @internal */
  private checkStyle(): void {
    if (!["plain", "rich"].includes(this.params.get("style") as string)) {
      this.params.set("style", "rich");
    }
  }

  /** @internal */
  private async loadLetter(): Promise<void> {
    this.letter = Letter.find(this.params.get("id") as string);

    if (!(await this.letter.isValid())) await this.head(":not_found");
  }

  /** @internal */
  private routes(): Record<string, (...args: unknown[]) => string> {
    return LetterOpenerWeb.trailtieRoutesUrlHelpers!();
  }
}

type LetterPaths = Record<
  "lettersPath" | "clearLettersPath" | "letterPath" | "deleteLetterPath",
  (...args: unknown[]) => string
>;

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "letter-opener-web/letters": LetterPaths;
    "letter-opener-web/letters/index": LetterPaths & Pick<LettersController, "letters">;
  }
}
