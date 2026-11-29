import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { URI } from "@blazetrails/addressable";
import type { Page } from "./page.js";

interface HeadersController {
  headers: Record<string, unknown> | { update?(h: object): unknown };
  request: { url: string; format(): { isJson?(): boolean } | null | undefined };
}

export class Headers {
  /** @internal */
  private page: Page;
  /** @internal */
  private controller: HeadersController;

  constructor({ page, controller }: { page: Page; controller: HeadersController }) {
    this.page = page;
    this.controller = controller;
  }

  async apply(): Promise<void> {
    if (this.isApplicable()) {
      const headers = await this.headers();
      const target = this.controller.headers as { update?(h: object): unknown };
      if (typeof target.update === "function") target.update(headers);
      else Object.assign(target, headers);
    }
  }

  /** @internal */
  private request(): HeadersController["request"] {
    return this.controller.request;
  }

  /** @internal */
  private async headers(): Promise<Record<string, string>> {
    const h: Record<string, string> = {};
    h["X-Total-Count"] = String(await this.page.recordset.recordsCount());
    if (!(await this.page.isLast())) h["Link"] = await this.nextPageLinkHeader();
    return h;
  }

  /** @internal */
  private isApplicable(): boolean {
    return this.request().format()?.isJson?.() === true;
  }

  /** @internal */
  private async nextPageLinkHeader(): Promise<string> {
    return this.linkHeader({ rel: "next", page: await this.page.nextParam() }).toString();
  }

  /** @internal */
  private linkHeader({ rel, page }: { rel: string; page: unknown }): string {
    return `<${this.uri({ page })}>; rel="${rel}"`;
  }

  /** @internal */
  private uri({ page }: { page: unknown }): string {
    const uri = URI.parse(this.request().url)!;
    uri.setQueryValues({
      ...(uri.queryValues() ?? {}),
      page: page as string,
    });
    return uri.toString();
  }
}

GearedPaginationSeat.Headers = Headers;
