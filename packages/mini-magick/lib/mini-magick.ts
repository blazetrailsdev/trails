import { version } from "./version.js";
import { Configuration } from "./configuration.js";
import { Utilities } from "./utilities.js";
import { Tool, type CliTool } from "./tool.js";
import "./image.js";
import type { Block } from "@blazetrails/ruby-compat/hash";
import { block as blockPass, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { extend } from "@blazetrails/ruby-compat/include";
import { rbSetClassPathString, TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

type BlockPass<F> = F & Pick<Block<unknown>, keyof Block<unknown>>;

export function isImagemagick7() {
  if (MiniMagick.graphicsmagick != null && MiniMagick.graphicsmagick !== false) {
    return false;
  }
  if (MiniMagick._imagemagick7 !== undefined) {
    return MiniMagick._imagemagick7;
  }
  return (MiniMagick._imagemagick7 = !!((Utilities.which("magick") ?? false) !== false));
}

export async function cliVersion(): Promise<string | null> {
  const output = await (MiniMagick.identify(
    blockPass((x: CliTool) => x.version()),
  ) as Promise<string>);
  return output.match(/\d+\.\d+\.\d+(-\d+)?/)?.[0] ?? null;
}

export const MiniMagick = { version, isImagemagick7, cliVersion } as {
  version: typeof version;
  isImagemagick7: typeof isImagemagick7;
  cliVersion: typeof cliVersion;
  _imagemagick7?: boolean;
} & Configuration &
  Record<
    ToolName,
    (
      ...args:
        | [Record<string, unknown>?, BlockPass<(tool: CliTool) => unknown>?]
        | [BlockPass<(tool: CliTool) => unknown>]
    ) => CliTool | Promise<unknown>
  >;
extend(MiniMagick, Configuration);

type ToolName =
  | "animate"
  | "compare"
  | "composite"
  | "conjure"
  | "convert"
  | "display"
  | "identify"
  | "import"
  | "mogrify"
  | "montage"
  | "stream";

for (const tool of [
  "animate",
  "compare",
  "composite",
  "conjure",
  "convert",
  "display",
  "identify",
  "import",
  "mogrify",
  "montage",
  "stream",
] as const) {
  MiniMagick[tool] = (
    ...args:
      | [Record<string, unknown>?, BlockPass<(tool: CliTool) => unknown>?]
      | [BlockPass<(tool: CliTool) => unknown>]
  ) => {
    const block = rbBlockGivenP(args.at(-1))
      ? (args.pop() as BlockPass<(tool: CliTool) => unknown>)
      : undefined;
    const options = (args[0] ?? {}) as Record<string, unknown>;
    const name = MiniMagick.isImagemagick7() && tool === "convert" ? "magick" : tool;
    return Tool.new(name, options, block);
  };
}
export class Error extends RuntimeError {}
export class Invalid extends StandardError {}
export class TimeoutError extends Error {}

rbSetClassPathString(Error, { name: "MiniMagick" }, "Error");
rbSetClassPathString(Invalid, { name: "MiniMagick" }, "Invalid");
rbSetClassPathString(TimeoutError, { name: "MiniMagick" }, "TimeoutError");

import "./constants.generated.js";

TopLevel.MiniMagick = MiniMagick;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    MiniMagick?: typeof MiniMagick;
  }
}
