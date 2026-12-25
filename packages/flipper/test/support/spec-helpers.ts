import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";

export async function silence<T>(block: () => T | Promise<T>): Promise<T> {
  const originalStderr = stderr.write;
  const originalStdout = stdout.write;

  const output = new StringIO();
  stderr.write = stdout.write = (chunk) => {
    output.write(chunk);
    return true;
  };

  try {
    return await block();
  } finally {
    stderr.write = originalStderr;
    stdout.write = originalStdout;
  }
}

export async function captureOutput(block: () => unknown): Promise<string> {
  const originalStderr = stderr.write;
  const originalStdout = stdout.write;

  const output = new StringIO();
  stdout.write = stderr.write = (chunk) => {
    output.write(chunk);
    return true;
  };

  try {
    await block();

    return output.string();
  } finally {
    stderr.write = originalStderr;
    stdout.write = originalStdout;
  }
}
