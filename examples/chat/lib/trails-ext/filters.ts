import type { Content } from "@blazetrails/actiontext";

export class Filters {
  private readonly filters: { apply(content: Content): Promise<Content> }[];

  constructor(...filters: { apply(content: Content): Promise<Content> }[]) {
    this.filters = filters;
  }

  async apply(content: Content): Promise<Content> {
    let result = content;
    for (const filter of this.filters) result = await filter.apply(result);
    return result;
  }
}
