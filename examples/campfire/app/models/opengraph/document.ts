import { isPresent } from "@blazetrails/activesupport";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Metadata } from "./metadata.ts";

type HtmlDocument = ReturnType<typeof Nokogiri.HTML5.parse>;
type OpengraphAttributes = Partial<Record<(typeof Metadata.ATTRIBUTES)[number], string>>;

export class Document {
  html: HtmlDocument;
  private _opengraphAttributes?: OpengraphAttributes;

  constructor(html: string | null) {
    this.html = Nokogiri.HTML5.parse(html ?? "");
  }

  get opengraphAttributes(): OpengraphAttributes {
    return (this._opengraphAttributes ??= this.extractOpengraphAttributes());
  }

  private extractOpengraphAttributes(): OpengraphAttributes {
    const opengraphTags = this.html
      .xpath('//*/meta[starts-with(@property, "og:") or starts-with(@name, "og:")]')
      .map((tag) => {
        const key = tag.isKey("property") ? "property" : "name";
        if (isPresent(tag.get("content"))) {
          return [
            tag.get(key)!.replaceAll("og:", ""),
            this.sanitizeContent(tag.get("content")!),
          ] as const;
        }
        return null;
      });

    const attributes = Object.fromEntries(opengraphTags.filter((t) => t != null));
    return Object.fromEntries(
      Metadata.ATTRIBUTES.filter((k) => Object.hasOwn(attributes, k)).map((k) => [
        k,
        attributes[k],
      ]),
    );
  }

  /** @missingRailsCall encode — PERMANENT */
  private sanitizeContent(content: string): string {
    return this.html.metaEncoding ? content : content.replace(/[\u0080-\u{10ffff}]/gu, "");
  }
}
