export class Renderer {
  private content: string;
  private readonly _head: string;
  private readonly _body: string;

  constructor({
    content,
    head = "",
    body = "",
  }: {
    content: string;
    head?: string;
    body?: string;
  }) {
    this.content = content;
    this._head = head;
    this._body = body;
  }

  render(): string {
    if (this.isHasHeadTag()) {
      this.insertHeadContent();
    }

    if (this.isHasBodyTag()) {
      this.insertBodyContent();
    }

    return this.content;
  }

  /** @internal */
  private isHasHeadTag(): boolean {
    return this.headTagIndex() >= 0;
  }

  /** @internal */
  private isHasBodyTag(): boolean {
    return this.bodyTagIndex() >= 0;
  }

  /** @internal */
  private insertHeadContent(): void {
    const index = this.headTagIndex();
    this.content = this.content.slice(0, index) + this._head + this.content.slice(index);
  }

  /** @internal */
  private insertBodyContent(): void {
    const index = this.bodyTagIndex();
    this.content = this.content.slice(0, index) + this._body + this.content.slice(index);
  }

  /** @internal */
  private headTagIndex(): number {
    return this.content.indexOf("</head");
  }

  /** @internal */
  private bodyTagIndex(): number {
    return this.content.indexOf("</body");
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Renderer, null, "HtmlPage::Renderer"]]);
