import "../constants.notes.generated.js";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { Base } from "../command/base.js";
import { Annotation, SourceAnnotationExtractor } from "../source-annotation-extractor.js";

export class NotesCommand extends Base {
  declare options: ThorOptions<Record<string, unknown> & { annotations?: string[] }>;

  static {
    this.classOption("annotations", {
      aliases: "-a",
      desc: "Filter by specific annotations, e.g. Foobar TODO",
      type: "array",
    });
    this.desc("notes", "Show comments in your code annotated with FIXME, OPTIMIZE, and TODO");
    this.methodAdded("perform");
  }

  async perform(..._args: string[]): Promise<void> {
    await this.bootApplicationBang();

    await this.displayAnnotations();
  }

  /** @internal */
  private async displayAnnotations(): Promise<void> {
    const annotations = this.options.annotations ?? Annotation.tags;
    const tag = annotations.length > 1;

    await SourceAnnotationExtractor.enumerate(annotations.join("|"), {
      tag,
      dirs: this.directories(),
    });
  }

  /** @internal */
  private directories(): string[] {
    return Annotation.directories;
  }
}
