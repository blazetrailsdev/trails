import type { Parameters } from "../../../../../../../actionpack/lib/action-controller/metal/strong-parameters.js";
import { Post } from "../models/post.js";

interface Check {
  ok: boolean;
}

interface Tally {
  summary: Check;
  [name: string]: Check;
}

declare const admin: boolean;
declare const upstream: { status: number };
declare const code: number;

export class PostsController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;
  declare params: Parameters<
    { post: { title: string; body: string; tags: string[] }; note: { text: string } } & Record<
      "page" | "sort" | "q" | "limit" | "id" | "slug" | "stray" | "author_id" | "price",
      string
    >
  >;
  declare request: { headers: { get(name: string): string | undefined } };
  declare response: { headers: { set(name: string, value: string): void } };

  index(): void {
    const page = this.params.fetch("page", 1);
    const sort = this.params.get("sort");
    const key = String(sort);
    this.params.get(key);
    this.filter();
    this.response.headers.set("Link", "<next>");
    this.render({ json: { page, sort, signature: this.request.headers.get("X-Signature") } });
  }

  async show(): Promise<void> {
    this.render({ json: await Post.find(Number(this.params.get("id"))) });
  }

  async byAuthor(): Promise<void> {
    this.render({ json: await Post.findBy({ authorId: Number(this.params.get("author_id")) }) });
  }

  feed(): void {
    if (!this.request.headers.get("Authorization")) {
      this.render({ json: null, status: 401 });
      return;
    }
    if (this.request.headers.get("X-Debug")) return;
    if (admin) this.response.headers.set("Link", "<next>");
    this.render({ json: { ok: true } });
  }

  partial(): void {
    const partial: Partial<Check> = {};
    this.render({ json: partial });
  }

  tally(): void {
    const tally: Tally = { summary: { ok: true } };
    this.render({ json: tally });
  }

  async byPrice(): Promise<void> {
    this.render({ json: await Post.findBy({ price: Number(this.params.get("price")) }) });
  }

  async bySlug(): Promise<void> {
    this.render({ json: await Post.findBy({ slug: String(this.params.get("slug")) }) });
  }

  create(): void {
    this.postParams();
    this.attrs();
    this.params.get("stray");
    this.render({ json: null, status: admin ? 404 : code });
  }

  update(): void {
    this.branchingParams();
    this.render({ json: null, status: upstream.status });
  }

  destroy(): void {
    this.render({ json: null, status: 2000 });
  }

  probe(): void {
    const checks: Record<string, Check> = {};
    this.render({ json: { status: "ok", checks } });
  }

  checks(): void {
    const checks: Record<string, Check> = {};
    this.render({ json: checks });
  }

  replace(): void {
    this.anyParams();
    this.render({ json: null });
  }

  private anyParams(): unknown {
    return this.params.require("post").permitBang();
  }

  private filter(): void {
    this.params.require("q");
    Number.parseInt(String(this.params.get("limit")));
  }

  private postParams(): unknown {
    return this.params.require("post").permit("title", "body", { tags: [] });
  }

  private attrs(): unknown {
    return this.params.require("note").permit("text");
  }

  private branchingParams(): unknown {
    if (admin) return this.params.require("post").permit("title", "body", { tags: [] });
    return this.params.require("post").permit("title");
  }
}
