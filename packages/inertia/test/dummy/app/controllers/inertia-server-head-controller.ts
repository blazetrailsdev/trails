import { InertiaRails } from "@blazetrails/inertia";
import { ApplicationController } from "./application-controller.js";

export class InertiaServerHeadController extends ApplicationController {
  static {
    this.inertiaConfig({ serverHead: true, layout: "meta" });

    this.beforeAction(function (this: InertiaServerHeadController) {
      this.inertiaMeta().add({
        name: "description",
        content: "Inertia rules",
        headKey: "first_head_key",
      });
    });
  }

  async basic(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { tagName: "title", innerContent: "The Inertia title" },
        {
          httpEquiv: "content-security-policy",
          content: "default-src 'self';",
          headKey: "csp_key",
        },
        {
          tagName: "script",
          type: "application/ld+json",
          innerContent: { "@context": "https://schema.org" },
          headKey: "ld_json",
        },
      ],
    });
  }

  async empty(): Promise<void> {
    this.inertiaMeta().clear();
    await this.render({ inertia: "TestComponent" });
  }

  async collision(): Promise<void> {
    await this.render({ inertia: "TestComponent", props: { head: "an unrelated prop" } });
  }

  async collisionWithoutMeta(): Promise<void> {
    this.inertiaMeta().clear();
    await this.render({ inertia: "TestComponent", props: { head: "an unrelated prop" } });
  }

  async collisionDeferred(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: { head: InertiaRails.defer(() => "deferred data") },
    });
  }
}
