import type { ActionController } from "@blazetrails/actionpack";
import { include } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.js";
import { MetaTaggable } from "./concerns/meta-taggable.js";

export class InertiaMetaController extends ApplicationController {
  static {
    include(this, MetaTaggable);

    this.beforeAction(":setDescriptionMetaTag", { only: ["fromBeforeFilter", "clearedMeta"] });
    this.beforeAction(":setDeduplicatableTags", { only: "autoDedup" });

    this.inertiaConfig({
      defaultRender(this: ActionController.Base) {
        return this.actionName === "metaWithDefaultRender";
      },
    });
  }

  async basic(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { name: "description", content: "Inertia rules", headKey: "first_head_key" },
        { tagName: "title", innerContent: "The Inertia title", headKey: "second_head_key" },
        {
          httpEquiv: "content-security-policy",
          content: "default-src 'self';",
          headKey: "third_head_key",
        },
      ],
    });
  }

  async multipleTitleTags(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { tagName: "title", innerContent: "The Inertia title", headKey: "first_head_key" },
        { title: "The second Inertia title", headKey: "second_head_key" },
      ],
    });
  }

  async fromBeforeFilter(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async withDuplicateHeadKeys(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { name: "description", content: "This is a description", headKey: "duplicate_key" },
        { name: "description2", content: "This is another description", headKey: "duplicate_key" },
      ],
    });
  }

  async overrideTagsFromModule(): Promise<void> {
    this.inertiaMeta().add({
      name: "meta_tag_from_concern",
      content: "This is overriden by the controller",
      headKey: "meta_tag_from_concern",
    });

    this.inertiaMeta().remove("unnecessary_tag");
    this.inertiaMeta().remove((tag) => tag.get("name") === "please_remove_me");

    await this.render({ inertia: "TestComponent" });
  }

  async autoDedup(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { name: "description", content: "Overridden description" },
        { property: "og:description", content: "Overridden Open Graph description" },
        { httpEquiv: "content-security-policy", content: "Overridden CSP" },
        { charset: "Overridden charset" },
      ],
    });
  }

  async allowedDuplicates(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { property: "article:author", content: "Cassian Andor", allowDuplicates: true },
        { property: "article:author", content: "Tony Gilroy", allowDuplicates: true },
      ],
    });
  }

  async clearedMeta(): Promise<void> {
    this.inertiaMeta().clear();

    await this.render({ inertia: "TestComponent" });
  }

  async metaWithDefaultRender(): Promise<void> {
    await this.render({
      inertia: { some: "prop" },
      meta: [{ name: "description", content: "default rendering still works" }],
    });
  }

  protected setDescriptionMetaTag(): void {
    this.inertiaMeta().add({
      name: "description",
      content: "This is a description set from a before filter",
      headKey: "before_filter_tag",
    });
  }

  protected setDeduplicatableTags(): void {
    this.inertiaMeta().add([
      { name: "description", content: "Default description" },
      { property: "og:description", content: "Default Open Graph description" },
      { httpEquiv: "content-security-policy", content: "Default CSP" },
      { charset: "Default charset" },
    ]);
  }
}
