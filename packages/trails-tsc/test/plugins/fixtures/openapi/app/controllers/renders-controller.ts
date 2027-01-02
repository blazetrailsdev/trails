import { Time } from "../../../../../../../date/lib/time.js";
import { Metadata, Opengraph } from "../models/metadata.js";

class Stamp {
  #at = 0;

  asJson(): string {
    return String(this.#at);
  }
}

class Link {
  #url = "";

  get label(): string {
    return this.#url;
  }

  asJson(_options: object | null = null): { url: string; at: Stamp } {
    return { url: this.#url, at: new Stamp() };
  }
}

declare const text: string;
declare const mixed: string | { count: number };

export class RendersController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  kept(): void {
    if (text === "") return this.render({ json: { count: 1 } });
    this.renderKept(text);
  }

  text(): void {
    this.render({ json: text });
  }

  mixed(): void {
    this.render({ json: mixed });
  }

  link(): void {
    this.render({ json: new Link() });
  }

  links(): void {
    this.render({ json: { links: [new Link()] } });
  }

  metadata(): void {
    this.render({ json: new Metadata() });
  }

  unfurled(): void {
    this.render({ json: text === "" ? null : new Metadata() });
  }

  opengraph(): void {
    this.render({ json: new Opengraph() });
  }

  times(): void {
    this.render({ json: { at: Time.now() } });
  }

  private renderKept(body: string): void {
    this.render({ json: body });
  }
}
