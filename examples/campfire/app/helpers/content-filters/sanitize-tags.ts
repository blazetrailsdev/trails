import { ActionText } from "@blazetrails/actiontext";
import { Filter } from "../../../lib/trails-ext/filter.ts";
import { EDITOR_FORMATTING_TAGS } from "./editor-formatting.ts";

export class SanitizeTags extends Filter {
  static get ALLOWED_TAGS(): string[] {
    return [
      ..."a abbr acronym address b big blockquote br cite code dd del dfn div dl dt em h1 h2 h3 h4 h5 h6 hr i ins kbd li ol p pre samp small span strong sub sup time tt ul var".split(
        " ",
      ),
      ...EDITOR_FORMATTING_TAGS,
      ActionText.Attachment!.tagName,
      "figure",
      "figcaption",
    ];
  }

  isApplicable(): boolean {
    return true;
  }

  async apply(): Promise<unknown> {
    return await this.fragment.replace(this.notAllowedTagsCssSelector(), () => null);
  }

  private notAllowedTagsCssSelector(): string {
    return SanitizeTags.ALLOWED_TAGS.map((tag) => `:not(${tag})`).join("");
  }
}
