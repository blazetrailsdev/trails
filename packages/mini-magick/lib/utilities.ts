import { File } from "@blazetrails/ruby-compat/file";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { MiniMagick } from "./mini-magick.js";

export function which(cmd: string) {
  const exts = ENV.PATHEXT != null ? stringSplit(ENV.PATHEXT, ";") : [""];
  for (const path of stringSplit(fetch(ENV, "PATH"), File.PATH_SEPARATOR)) {
    for (const ext of exts) {
      const exe = File.join(path, `${cmd}${ext}`);
      if (File.isExecutable(exe)) {
        return exe;
      }
    }
  }
  return null;
}

export function tempfile(extension: string, block?: (tempfile: Tempfile) => unknown) {
  const tempfile = Tempfile.new(["mini_magick", extension], MiniMagick.tmpdir, {
    binmode: true,
  });
  if (block != null) {
    block(tempfile);
  }
  tempfile.close();
  return tempfile;
}

export const Utilities = {
  name: "MiniMagick::Utilities",
  which,
  tempfile,
};
