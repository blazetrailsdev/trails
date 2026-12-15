import { locale } from "@blazetrails/i18n";
import { TopLevel, constSet, RuntimeError, StandardError, block } from "@blazetrails/ruby-compat";
import { Base } from "../../lib/base.js";
import { JobBuffer } from "../support/job-buffer.js";

export class TranslatedRaisingJob extends Base {
  static toString(): string {
    return "TranslatedRaisingJob";
  }

  perform(): void {
    throw new RuntimeError("boom");
  }
}
constSet(TopLevel, "TranslatedRaisingJob", TranslatedRaisingJob);

TranslatedRaisingJob.rescueFrom(
  StandardError,
  block(() => {
    JobBuffer.add(locale());
  }),
);
