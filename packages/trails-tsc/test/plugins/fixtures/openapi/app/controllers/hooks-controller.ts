import type { Parameters } from "../../../../../../../actionpack/lib/action-controller/metal/strong-parameters.js";
import type { UploadedFile } from "../../../../../../../actionpack/lib/action-dispatch/http/upload.js";

declare const params: Parameters<{
  token: string;
  email: string;
  coupon: string;
  q: string;
  subscription: { plan: string };
  title: string;
  avatar: UploadedFile;
}>;

interface WebhookEvent {
  type: string;
  id: number;
}

export class HooksController {
  declare request: { body: { read(): Promise<string> }; rawPost: string };
  declare render: <J>(options: { json?: J; status?: string | number }) => void;
  declare head: (status: string | number) => void;
  declare redirectTo: (location: string, options?: { status?: string | number }) => void;

  async receive(): Promise<void> {
    const event = JSON.parse(await this.request.body.read()) as WebhookEvent;
    this.render({ json: { id: event.id } });
  }

  raw(): void {
    void this.request.rawPost;
    this.head(":ok");
  }

  untyped(): void {
    JSON.parse(this.request.rawPost);
    this.head(":ok");
  }

  signup(): void {
    params.require("token");
    params.fetch("email");
    this.head(":created");
  }

  subscribe(): void {
    params.require("subscription").permit("plan");
    params.fetch("coupon");
    this.head(":created");
  }

  upload(): void {
    params.permit("title", "avatar");
    this.head(204);
  }

  search(): void {
    params.get("q");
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
}
