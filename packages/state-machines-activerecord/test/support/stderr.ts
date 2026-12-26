import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";

const { write } = stderr;

export function captureStderr(): StringIO {
  const io = new StringIO();
  stderr.write = (chunk) => {
    io.write(chunk);
    return true;
  };
  return io;
}

export function restoreStderr(): void {
  stderr.write = write;
}

export function captureIo(block: () => unknown): [string, string] {
  const io = captureStderr();
  try {
    block();
  } finally {
    restoreStderr();
  }
  return ["", io.string()];
}
