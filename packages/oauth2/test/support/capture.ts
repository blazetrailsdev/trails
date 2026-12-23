import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";

export async function capture(name: "stdout" | "stderr", block: () => unknown): Promise<string> {
  const stream = name === "stdout" ? stdout : stderr;
  const write = stream.write;
  let captured = "";
  stream.write = (chunk: string) => {
    captured += chunk;
    return true;
  };
  try {
    await block();
  } finally {
    stream.write = write;
  }
  return captured;
}
