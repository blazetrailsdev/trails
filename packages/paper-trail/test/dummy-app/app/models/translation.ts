import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Translation extends ApplicationRecord {
  declare content: string | null;
  declare draft_status: string | null;
  declare headline: string | null;
  declare language_code: string | null;

  static {
    constSet(TopLevel, "Translation", this);
    this.hasPaperTrail({
      if: (t: Translation) => t.language_code === "US",
      unless: (t: Translation) => t.draft_status === "DRAFT",
    });
  }
}
