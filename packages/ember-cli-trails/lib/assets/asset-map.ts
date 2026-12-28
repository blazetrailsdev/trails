import "../constants.asset-map.generated.js";
import { HTML4 } from "@blazetrails/nokogiri";
import { BuildError } from "./errors.js";
import { Url } from "./url.js";

type Document = ReturnType<typeof HTML4.parse>;

export class AssetMap {
  private readonly name: string;
  private readonly assetMap: { assets?: Record<string, string>; prepend?: string };
  private readonly indexHtml: { read(): string | Promise<string> };
  private _document?: Document;

  constructor({
    name,
    assetMap,
    indexHtml,
  }: {
    name: string;
    assetMap: { assets?: Record<string, string>; prepend?: string };
    indexHtml: { read(): string | Promise<string> };
  }) {
    this.name = name;
    this.assetMap = assetMap;
    this.indexHtml = indexHtml;
  }

  async javascripts(): Promise<string[]> {
    this.assertAssetMapBang();

    return [...(await this.document()).css("script")]
      .map((script) => this.assetFor(script.get("src")))
      .filter((asset) => asset != null);
  }

  async stylesheets(): Promise<string[]> {
    this.assertAssetMapBang();

    return [...(await this.document()).css('link[rel="stylesheet"]')]
      .map((link) => this.assetFor(link.get("href")))
      .filter((asset) => asset != null);
  }

  /** @internal */
  private async document(): Promise<Document> {
    return (this._document ??= HTML4.parse(await this.indexHtml.read()));
  }

  /** @internal */
  private assetFor(url: string | null): string | null {
    if (url == null || url === "") {
      return null;
    } else if (Url.isRemote(url)) {
      return url;
    } else {
      return this.assetMatching(url);
    }
  }

  /** @internal */
  private assetMatching(url: string): string {
    const matchingAsset = this.pathSuffixes(url).find((suffix) => this.files().includes(suffix));

    if (matchingAsset === undefined) {
      this.raiseMissingAsset(url);
    }

    return this.prepend() + matchingAsset;
  }

  /** @internal */
  private pathSuffixes(url: string): string[] {
    const segments = url.split("/").filter((segment) => segment !== "");

    return segments.map((_segment, index) => segments.slice(index).join("/"));
  }

  /** @internal */
  private prepend(): string {
    return this.assetMap.prepend ?? "";
  }

  /** @internal */
  private files(): string[] {
    return Object.values(this.assets());
  }

  /** @internal */
  private assets(): Record<string, string> {
    return this.assetMap.assets ?? {};
  }

  /** @internal */
  private raiseMissingAsset(url: string): never {
    throw new BuildError(`Failed to find assets matching \`${url}\``);
  }

  /** @internal */
  private assertAssetMapBang(): void {
    if (Object.keys(this.assets()).length === 0) {
      throw new BuildError(`            Missing \`${this.name}/assets/assetMap.json\`\n`);
    }
  }
}
