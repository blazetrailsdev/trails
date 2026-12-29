import type { Parameters } from "../../../../../../../actionpack/lib/action-controller/metal/strong-parameters.js";
import type { Request } from "../../../../../../../actionpack/lib/action-dispatch/http/request.js";
import type { UploadedFile } from "../../../../../../../actionpack/lib/action-dispatch/http/upload.js";

declare const params: Parameters<{
  token: string;
  name: string;
  email: string;
  coupon: string;
  q: string;
  subscription: { plan: string };
  title: string;
  avatar: UploadedFile;
  cover?: UploadedFile;
  files: UploadedFile[];
  user: { name: string };
  since: Date;
  profile?: { bio: string; links: { url: string } };
  a: { b: { c: string } };
  b: { c: string };
}>;

interface WebhookEvent {
  type: string;
  id: number;
}

export class HooksController {
  declare request: Request;
  declare render: <J>(options: { json?: J; status?: string | number }) => void;
  declare head: (status: string | number, options?: { location?: string }) => void;
  declare redirectTo: (
    options: string | { action?: string; status?: string | number },
    responseOptions?: { status?: string | number },
  ) => void;

  receive(): void {
    const event = JSON.parse(this.request.body.read()) as WebhookEvent;
    this.render({ json: { id: event.id } });
  }

  raw(): void {
    void this.request.rawPost;
    this.head(":ok");
  }

  control(): void {
    if (params.get("name") === "") return this.head(":bad_request");
    params.require("token");
    void this.request.rawPost;
    this.head(":ok");
  }

  merge(): void {
    const event = JSON.parse(this.request.rawPost as string) as WebhookEvent & { q: string };
    params.get("q");
    params.get("name");
    this.head(":created", { location: `/hooks/${event.id}` });
  }

  refused(): void {
    if (params.get("name") === "") return this.render({ json: { error: "name" } });
    if (params.get("email") === "") return this.render({ json: { error: "email" } });
    if (params.get("title") === "") return this.render({ json: { count: 1 } });
    this.render({ json: { error: "other" } });
  }

  local(): void {
    const payload = this.request.rawPost as string;
    const event = JSON.parse(payload) as WebhookEvent;
    this.head(":created", { location: `/hooks/${event.id}` });
  }

  nested(): void {
    params.require("user").fetch("name");
    if (params.get("title") === "") this.render({ json: { moved: true }, status: 301 });
    this.redirectTo({ action: "index", status: 301 });
  }

  deep(): void {
    params.require("a").require("b").fetch("c");
    params.get("b");
    this.head(":ok");
  }

  listed(): void {
    if (params.get("title") === "") params.permit("title");
    else params.permit("name");
    params.fetch("page", 1);
    params.fetch("tags", []);
    params.fetch("meta", {});
    this.head(":ok");
  }

  bound(): void {
    const user = params.require("user");
    user.fetch("name");
    params.fetch("avatar");
    user.permit("name");
    this.redirectTo({ status: 307 });
  }

  filters(): void {
    params.get("since");
    params.get("profile");
    this.head(":ok");
  }

  account(): void {
    params.require("user").permit("name").fetch("name");
    params.fetch("name");
    this.head(":ok");
  }

  profile(): void {
    this.userParams().fetch("name");
    this.userParams().fetch("other");
    this.head(":ok");
  }

  keyless(): void {
    params.permit("title").fetch("title");
    this.head(":ok");
  }

  untyped(): void {
    JSON.parse(this.request.rawPost as string);
    this.head(":ok");
  }

  signup(): void {
    params.require("token");
    params.fetch("email");
    params.fetch("draft", false);
    params.fetch("page", 1);
    this.head(":created");
  }

  subscribe(): void {
    params.require("subscription").permit("plan");
    params.fetch("coupon");
    this.head(":created");
  }

  upload(): void {
    params.permit("title", "avatar", "cover", { files: [] });
    this.head(204);
  }

  search(): void {
    params.get("q");
    params.fetch("avatar");
    this.head(":ok");
  }

  create(): void {
    if (params.get("title") === "") {
      this.redirectTo("/hooks/new", { status: ":see_other" });
      return;
    }
    this.redirectTo("/hooks");
  }

  destroy(): void {
    this.head(":no_content");
  }

  private userParams() {
    return params.require("user").permit("name");
  }
}
