import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Chunk } from "../lib/chunky-png.js";

export function resourceFile(name: string): string {
  return new URL(`./resources/${name}`, import.meta.url).pathname;
}

export function serializedChunk(chunk: Chunk.Base): Chunk.Base {
  const stream = new StringIO<Uint8Array>(new Uint8Array(0));
  chunk.write(stream);
  stream.rewind();
  return Chunk.read(stream);
}
