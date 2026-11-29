import { Content } from "@blazetrails/actiontext";

export abstract class Filter {
  static async apply(this: new (content: Content) => Filter, content: Content): Promise<Content> {
    const filter = new this(content);
    return (await filter.isApplicable())
      ? new Content(await filter.apply(), { canonicalize: false })
      : content;
  }

  protected readonly content: Content;

  constructor(content: Content) {
    this.content = content;
  }

  abstract isApplicable(): boolean | Promise<boolean>;

  abstract apply(): unknown;

  protected get fragment(): Content["fragment"] {
    return this.content.fragment;
  }
}
