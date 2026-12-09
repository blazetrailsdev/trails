import { isPresent } from "@blazetrails/activesupport";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { rbObjDup } from "@blazetrails/ruby-compat";
import { OpengraphEmbed } from "../../../lib/trails-ext/actiontext-opengraph-embeds.ts";
import { Filter } from "../../../lib/trails-ext/filter.ts";

type Node = {
  get(name: string): string | null;
  atCss(s: string): unknown;
  setInnerHtml(nodeOrTags: string): void;
  toString(): string;
};

const TWITTER_DOMAINS = ["x.com", "twitter.com"];
const TWITTER_DOMAIN_MAPPING: Record<string, string> = { "x.com": "twitter.com" };

export class RemoveSoloUnfurledLinkText extends Filter {
  static readonly TWITTER_DOMAINS = TWITTER_DOMAINS;
  static readonly TWITTER_DOMAIN_MAPPING = TWITTER_DOMAIN_MAPPING;

  async isApplicable(): Promise<boolean> {
    return (
      this.normalizeTweetUrl(await this.soloUnfurledUrl()) ===
      this.normalizeTweetUrl(await this.content.toPlainText())
    );
  }

  async apply(): Promise<unknown> {
    if (this.isTrixBody()) {
      return await this.removeLinkTextFromWrappingDiv();
    } else {
      return await this.removeLinkParagraphs();
    }
  }

  private async soloUnfurledUrl(): Promise<string | null> {
    const links = this.unfurledLinks();
    if (links.length === 1) return (await OpengraphEmbed.fromNode(links[0]))?.href ?? null;
    return null;
  }

  private unfurledLinks(): Node[] {
    return [
      ...this.fragment.findAll(
        `action-text-attachment[@content-type='${OpengraphEmbed.OPENGRAPH_EMBED_CONTENT_TYPE}']`,
      ),
    ];
  }

  private normalizeTweetUrl(url: string | null): string | null {
    if (!this.isTwitterUrl(url)) return url;

    try {
      const uri = URI.parse(url!);

      const u = rbObjDup(uri);
      u.host = TWITTER_DOMAIN_MAPPING[uri.host?.toLowerCase() ?? ""] ?? uri.host;
      u.query = null;
      return u.toString();
    } catch (e) {
      if (e instanceof InvalidURIError) return url;
      throw e;
    }
  }

  private isTwitterUrl(url: string | null): boolean {
    return isPresent(url) && TWITTER_DOMAINS.some((domain) => url!.trim().includes(domain));
  }

  private isTrixBody(): boolean {
    return [...this.fragment.findAll("div")].length > 0;
  }

  private async removeLinkTextFromWrappingDiv(): Promise<unknown> {
    return await this.fragment.replace("div", (node) => {
      (node as unknown as Node).setInnerHtml(this.unfurledLinks()[0].toString());
      return node;
    });
  }

  private async removeLinkParagraphs(): Promise<unknown> {
    return await this.fragment.replace("p", (node) =>
      (node as unknown as Node).atCss("action-text-attachment") ? node : null,
    );
  }
}
