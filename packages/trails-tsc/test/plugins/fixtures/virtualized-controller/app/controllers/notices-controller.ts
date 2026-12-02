import { noticeOrigin, serializeNotices } from "../serializers/notice-json.js";
import { ApplicationController } from "./application-controller.js";

interface Parameters<T> {
  require<K extends keyof T>(key: K): Parameters<T[K]>;
  permit<K extends keyof T>(...keys: K[]): Parameters<Pick<T, K>>;
}

interface Notice {
  level: "info" | "warn";
  text: string;
}

declare const notice: Notice;
declare const params: Parameters<{ notice: { text: string } }>;

export class NoticesController extends ApplicationController {
  index(): void {
    this.render({ json: { error: "not found" }, status: 404 });
  }

  show(): void {
    this.render({ json: notice });
  }

  recent(): void {
    this.render({ json: { notices: serializeNotices(), total: 0, origin: noticeOrigin() } });
  }

  create(): void {
    params.require("notice").permit("text");
    this.render({ json: { ok: true } });
  }
}
