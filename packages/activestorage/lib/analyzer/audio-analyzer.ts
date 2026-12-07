import { compact } from "@blazetrails/activesupport";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { IO } from "@blazetrails/ruby-compat/io";
import { JSON } from "@blazetrails/ruby-compat/json";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelHash } from "@blazetrails/ruby-compat/kernel-hash";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { Process } from "@blazetrails/ruby-compat/process";
import type { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { ActiveStorage } from "../active-storage.js";
import { Analyzer } from "../analyzer.js";
import type { Blob } from "../app/models/active-storage/blob.js";

type Stream = { [k: string]: unknown };
type Probe = { streams?: Stream[] | null; [k: string]: unknown };

export class AudioAnalyzer extends Analyzer {
  private _audioStream?: Stream;
  private _probe?: Promise<Probe>;

  static override isAccept(blob: Blob): boolean | undefined {
    return blob.isAudio();
  }

  override async metadata(): Promise<{ [k: string]: unknown }> {
    return compact({
      duration: await this.duration(),
      bitRate: await this.bitRate(),
      sampleRate: await this.sampleRate(),
      tags: await this.tags(),
    });
  }

  /** @internal */
  protected async duration(): Promise<number | null> {
    const duration = (await this.audioStream())["duration"];
    return duration != null ? kernelFloat(duration) : null;
  }

  /** @internal */
  protected async bitRate(): Promise<number | bigint | null> {
    const bitRate = (await this.audioStream())["bit_rate"];
    return bitRate != null ? kernelInteger(bitRate) : null;
  }

  /** @internal */
  protected async sampleRate(): Promise<number | bigint | null> {
    const sampleRate = (await this.audioStream())["sample_rate"];
    return sampleRate != null ? kernelInteger(sampleRate) : null;
  }

  /** @internal */
  protected async tags(): Promise<Stream | null> {
    const tags = (await this.audioStream())["tags"];
    return tags != null ? (kernelHash(tags) as Stream) : null;
  }

  /** @internal */
  protected async audioStream(): Promise<Stream> {
    return (this._audioStream ??=
      (await this.streams()).find((stream) => stream["codec_type"] === "audio") ?? {});
  }

  /** @internal */
  protected async streams(): Promise<Stream[]> {
    return (await this.probe())["streams"] ?? [];
  }

  /** @internal */
  protected probe(): Promise<Probe> {
    return (this._probe ??= this.downloadBlobToTempfile((file) => this.probeFrom(file)));
  }

  /**
   * @internal
   * @missingRailsName read — PERMANENT
   */
  protected async probeFrom(file: Tempfile): Promise<Probe> {
    try {
      return await this.instrument(File.basename(this.ffprobePath()), () =>
        IO.popen(
          [
            this.ffprobePath(),
            "-print_format",
            "json",
            "-show_streams",
            "-show_format",
            "-v",
            "error",
            ...(ActiveStorage.ffmpegFormatWhitelistArguments() ?? []),
            file.path(),
          ],
          async (output) =>
            JSON.parse(new TextDecoder().decode((await output.readAsync()) as Uint8Array)) as Probe,
        ).then((result) => {
          if (!Process.lastStatus!.isSuccess())
            this.logger.warn(
              `Audio analysis failed because ffprobe exited with status ${Process.lastStatus!.exitstatus()}. The file may be corrupt, or in a format outside config.active_storage.ffmpeg_allowed_formats.`,
            );
          return result;
        }),
      );
    } catch (error) {
      if (!(error instanceof Errno.ENOENT)) throw error;
      this.logger.info("Skipping audio analysis because ffprobe isn't installed");
      return {};
    }
  }

  /** @internal */
  protected ffprobePath(): string {
    return (ActiveStorage.paths["ffprobe"] ?? "ffprobe") as string;
  }
}
