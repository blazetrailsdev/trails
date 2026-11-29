import { ActionText } from "@blazetrails/actiontext";
import { ContentHelper } from "@blazetrails/actiontext/app/helpers/action-text/content-helper";
import { Filter } from "../../../lib/trails-ext/filter.ts";
import { SanitizeTags } from "./sanitize-tags.ts";

type SanitizerClass = {
  new (): { sanitize(html: string, options: { tags: string[]; attributes: string[] }): string };
  allowedAttributes: Iterable<string>;
};

const EXTRA_ALLOWED_ATTRIBUTES = ["class"];

export class SanitizeAttributes extends Filter {
  isApplicable(): boolean {
    return true;
  }

  apply(): string {
    return this.sanitizer().sanitize(this.fragment.toHtml(), {
      tags: this.allowedTags(),
      attributes: this.allowedAttributes(),
    });
  }

  private sanitizer(): InstanceType<SanitizerClass> {
    return new (this.sanitizerClass())();
  }

  private sanitizerClass(): SanitizerClass {
    return ContentHelper.sanitizer.constructor as unknown as SanitizerClass;
  }

  private allowedTags(): string[] {
    return SanitizeTags.ALLOWED_TAGS;
  }

  private allowedAttributes(): string[] {
    return [...this.standardAllowedAttributes(), ...EXTRA_ALLOWED_ATTRIBUTES];
  }

  private standardAllowedAttributes(): string[] {
    return [
      ...(ContentHelper.allowedAttributes ??
        new Set([
          ...this.sanitizerClass().allowedAttributes,
          ...ActionText.Attachment!.ATTRIBUTES,
        ])),
    ];
  }
}
