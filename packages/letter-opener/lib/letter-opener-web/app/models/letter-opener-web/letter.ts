import { constSet } from "@blazetrails/ruby-compat/include";
import { htmlSafe, isPresent, type SafeBuffer } from "@blazetrails/activesupport";
import { Document } from "@blazetrails/activesupport/rexml/document";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { fetch } from "@blazetrails/ruby-compat/hash";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { LetterOpenerWeb } from "../../../letter-opener-web.js";

type Style = "plain" | "rich";

export class Letter {
  private static _lettersLocation: string | Pathname | null = null;

  readonly id: string;
  readonly sentAt: Date | undefined;

  private _plainText?: string;
  private _richText?: string;
  private _attachments?: Record<string, string>;

  static get lettersLocation(): string | Pathname {
    return (this._lettersLocation ??= LetterOpenerWeb.config().lettersLocation);
  }

  static set lettersLocation(directory: string | Pathname) {
    LetterOpenerWeb.configure((config) => (config.lettersLocation = directory));
    this._lettersLocation = null;
  }

  static async search(): Promise<Letter[]> {
    const letters: Letter[] = [];
    for (const folder of await Dir.globAsync(`${LetterOpenerWeb.config().lettersLocation}/*`)) {
      letters.push(new this({ id: File.basename(folder), sentAt: await File.mtimeAsync(folder) }));
    }
    return letters.sort((a, b) => a.sentAt!.getTime() - b.sentAt!.getTime()).reverse();
  }

  static find(id: string): Letter {
    return new this({ id });
  }

  static async destroyAll(): Promise<void> {
    await FileUtils.rmRfAsync(LetterOpenerWeb.config().lettersLocation.toString());
  }

  constructor(params: { id: string; sentAt?: Date }) {
    this.id = fetch<string>(params, "id");
    this.sentAt = params.sentAt;
  }

  async headers(): Promise<SafeBuffer | string> {
    let html: string | undefined;
    if (await this.isStyleExists("rich")) html = await this.readFile("rich");
    html ??= await this.readFile("plain");

    const matchData =
      /<body>\s*<div[^>]+id="container">\s*<div[^>]+id="message_headers">\s*(<dl>.+<\/dl>)/s.exec(
        html,
      );
    if (matchData && isPresent(matchData[1])) {
      return htmlSafe(this.removeAttachmentsLink(matchData[1]));
    }

    return "UNABLE TO PARSE HEADERS";
  }

  async plainText(): Promise<string> {
    return (this._plainText ??= this.adjustLinkTargets(await this.readFile("plain")));
  }

  async richText(): Promise<string> {
    return (this._richText ??= this.adjustLinkTargets(await this.readFile("rich")));
  }

  toParam(): string {
    return this.id;
  }

  async defaultStyle(): Promise<Style> {
    return (await this.isStyleExists("rich")) ? "rich" : "plain";
  }

  async attachments(): Promise<Record<string, string>> {
    if (this._attachments == null) {
      const hash: Record<string, string> = {};
      for (const file of await Dir.globAsync(`${this.baseDir()}/attachments/*`)) {
        hash[File.basename(file)] = File.expandPath(file);
      }
      this._attachments = hash;
    }
    return this._attachments;
  }

  async delete(): Promise<void> {
    if (!(await this.isValid())) return;

    await FileUtils.rmRfAsync(this.baseDir().toString());
  }

  async isValid(): Promise<boolean> {
    return (await this.isExists()) && this.isBaseDirWithinLettersLocation();
  }

  /** @internal */
  private removeAttachmentsLink(headers: string): string {
    const xml = new Document(headers);
    const labelElement = xml.root!.elements.find((e) =>
      /attachments:/i.test(e.getText()?.value ?? ""),
    );

    if (labelElement) {
      xml.root!.deleteElement(labelElement.nextElement());
      xml.root!.deleteElement(labelElement);
    }

    return xml.toString();
  }

  /** @internal */
  private baseDir(): Pathname {
    return (LetterOpenerWeb.config().lettersLocation as Pathname).join(this.id).cleanpath();
  }

  /** @internal */
  private async readFile(style: Style): Promise<string> {
    return File.readAsync(`${this.baseDir()}/${style}.html`);
  }

  /** @internal */
  private async isStyleExists(style: Style): Promise<boolean> {
    return File.isExistAsync(`${this.baseDir()}/${style}.html`);
  }

  /** @internal */
  private async isExists(): Promise<boolean> {
    return File.isExistAsync(this.baseDir().toString());
  }

  /** @internal */
  private isBaseDirWithinLettersLocation(): boolean {
    return this.baseDir()
      .toString()
      .startsWith(LetterOpenerWeb.config().lettersLocation.toString());
  }

  /** @internal */
  private adjustLinkTargets(contents: string): string {
    for (const [link] of contents.matchAll(/<a\s[^>]+>[^]*?<\/a>/g)) {
      const fixedLink = this.fixLinkHtml(link);
      const xml = new Document(fixedLink).root!;
      if (/(plain|rich).html/.test(xml.attributes.get("href") ?? "")) continue;

      xml.attributes.set("target", "_blank");
      if (xml.text == null) xml.addText("");
      contents = contents.replaceAll(link, () => xml.toString());
    }
    return contents;
  }

  /** @internal */
  private fixLinkHtml(linkHtml: string): string {
    let fixedLink = linkHtml.replaceAll("<br>", "<br/>");
    for (const [img] of fixedLink.matchAll(/<img(?:[^>]+?)>/g)) {
      let fixedImg = img;
      if (!img.endsWith("/>")) fixedImg = fixedImg.replace(/>$/, "/>");
      fixedLink = fixedLink.replaceAll(img, () => fixedImg);
    }
    return fixedLink;
  }
}

constSet(LetterOpenerWeb, "Letter", Letter);
