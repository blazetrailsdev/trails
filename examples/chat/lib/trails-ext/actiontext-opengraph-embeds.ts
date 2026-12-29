import { HTTP } from "@blazetrails/ruby-compat/uri/http";
import { ActionText } from "@blazetrails/actiontext";
import { Model } from "@blazetrails/activemodel";
import { include, stringSplit } from "@blazetrails/ruby-compat";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Nokogiri } from "@blazetrails/nokogiri";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { Current } from "../../app/models/current.ts";

type Node = { get(name: string): string | null };

const OPENGRAPH_EMBED_CONTENT_TYPE = "application/vnd.actiontext.opengraph-embed";
const TWITTER_AVATAR_URL_PREFIX = "https://pbs.twimg.com/profile_images";

export class OpengraphEmbed {
  static readonly OPENGRAPH_EMBED_CONTENT_TYPE = OPENGRAPH_EMBED_CONTENT_TYPE;
  static readonly TWITTER_AVATAR_URL_PREFIX = TWITTER_AVATAR_URL_PREFIX;

  static {
    include(this, Model);
  }

  declare isValid: () => Promise<boolean>;

  href: string | null = null;
  url: string | null = null;
  filename: string | null = null;
  description: string | null = null;

  constructor(
    attributes: Partial<Pick<OpengraphEmbed, "href" | "url" | "filename" | "description">> = {},
  ) {
    Object.assign(this, attributes);
  }

  static async fromNode(node: Node): Promise<OpengraphEmbed | null> {
    const contentType = node.get("content-type");
    if (contentType != null) {
      if (contentType.match(OPENGRAPH_EMBED_CONTENT_TYPE)) {
        const attachment = new this(this.attributesFromNode(node));
        if (await attachment.isValid()) return attachment;
      }
    }
    return null;
  }

  private static attributesFromNode(node: Node): Partial<OpengraphEmbed> {
    if (isPresent(node.get("filename"))) {
      return {
        href: this.webUrl(node.get("href")),
        url: this.webUrl(node.get("url")),
        filename: node.get("filename"),
        description: node.get("caption"),
      };
    } else {
      return this.attributesFromContent(String(node.get("content") ?? ""));
    }
  }

  private static attributesFromContent(content: string): Partial<OpengraphEmbed> {
    const fragment = Nokogiri.HTML5.fragment(content);
    const title = fragment.atCss(".og-embed__title");
    const link = title?.atCss("a") ?? null;

    return {
      href: this.webUrl(link?.get("href") ?? null),
      url: this.webUrl(fragment.atCss(".og-embed__image img")?.get("src") ?? null),
      filename: (link ?? title)?.text()!.trim() ?? null,
      description: fragment.atCss(".og-embed__description")?.text()!.trim() ?? null,
    };
  }

  private static webUrl(value: string | null): string | null {
    if (isBlank(value)) return null;

    try {
      const parsed = URI.parse(value!);
      return parsed instanceof HTTP && this.isElsewhere(parsed.host) ? value : null;
    } catch (e) {
      if (e instanceof InvalidURIError) return null;
      throw e;
    }
  }

  private static isElsewhere(host: string | null): boolean {
    if (!this.isNamedHost(host)) return false;

    return this.canonicalHost(host!) !== this.canonicalHost(String(Current.requestHost ?? ""));
  }

  private static isNamedHost(host: string | null): boolean {
    return (
      isPresent(host) &&
      !host!.includes("%") &&
      host!.includes(".") &&
      this.isDomainEnding(stringSplit(host!, ".").at(-1) as string)
    );
  }

  private static isDomainEnding(label: string): boolean {
    return label.match(/[a-z]/i) != null && label.match(/^0x/i) == null;
  }

  private static canonicalHost(host: string): string {
    const h = host.toLowerCase();
    return h.endsWith(".") ? h.slice(0, -1) : h;
  }

  isTwitterAvatar(): boolean {
    return String(this.url ?? "").startsWith(TWITTER_AVATAR_URL_PREFIX);
  }

  attachableContentType(): string {
    return OPENGRAPH_EMBED_CONTENT_TYPE;
  }

  attachablePlainTextRepresentation(_caption: unknown): string {
    return "";
  }

  toPartialPath(): string {
    return "action-text/attachables/opengraph-embed";
  }
}

(ActionText.Attachment as unknown as { OpengraphEmbed: typeof OpengraphEmbed }).OpengraphEmbed =
  OpengraphEmbed;
