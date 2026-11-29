import { PreviewError } from "@blazetrails/activestorage/errors";
import { VideoPreviewer } from "@blazetrails/activestorage/previewer/video-previewer";
import { chomp, IO, Process, Tempfile, Timeout } from "@blazetrails/ruby-compat";

export class TimeLimitedVideoPreviewer extends VideoPreviewer {
  static readonly TIME_LIMIT = 10;

  protected override async capture(...argv: [...string[], { to: Tempfile }]): Promise<void> {
    const { to } = argv.pop() as { to: Tempfile };
    to.binmode();

    await this.openTempfile(async (err) => {
      await IO.popen(argv, { in: IO.NULL, err }, async (out) => {
        try {
          await Timeout.timeout(TimeLimitedVideoPreviewer.TIME_LIMIT, null, null, () =>
            IO.copyStream(out, to),
          );
        } catch (e) {
          if (!(e instanceof Timeout.Error)) throw e;
          Process.kill("KILL", (out as unknown as { pid: number }).pid);
          throw new PreviewError(
            `${argv[0]} took longer than ${TimeLimitedVideoPreviewer.TIME_LIMIT} seconds`,
          );
        }
      });
      err.rewind();

      if (!Process.lastStatus!.isSuccess()) {
        throw new PreviewError(
          `${argv[0]} failed (status ${Process.lastStatus!.exitstatus()}): ${chomp(String(err.read() ?? ""))}`,
        );
      }
    });

    to.rewind();
  }
}
