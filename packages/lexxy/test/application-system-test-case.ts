import { File } from "@blazetrails/ruby-compat";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { vite } from "../../actionpack/lib/action-dispatch/system-testing/server.js";
import "../../activerecord/test/support/test-setup-worker-db.js";
import "../../activerecord/test/support/test-setup-dy.js";
import "../../activerecord/test/cases/helper.js";
import "./test-helper.js";
import "./dummy/app/controllers/posts-controller.js";
import "./dummy/app/controllers/people-controller.js";
import "./dummy/app/controllers/groups-controller.js";

vite.config.root = File.expandPath("dummy", import.meta.dirname);
await SystemTestCase.startApplication(
  await import("vitest"),
  await import("vite"),
  await import("playwright"),
);

export class ApplicationSystemTestCase extends SystemTestCase {
  postsUrl(): string {
    return this.methodMissing("postsUrl") as string;
  }

  newPostPath(): string {
    return this.methodMissing("newPostPath") as string;
  }

  postUrl(post: unknown): string {
    return this.methodMissing("postUrl", post) as string;
  }

  editPostUrl(post: unknown, options: Record<string, unknown> = {}): string {
    return this.methodMissing("editPostUrl", post, options) as string;
  }
}
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium" });
