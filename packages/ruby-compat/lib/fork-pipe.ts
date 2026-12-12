import { pipe2 } from "./fork-children.js";
import { getFs } from "./fs-adapter.js";
import { IO } from "./io.js";

class ForkPipeIO extends IO {
  constructor(fd: number, vmode: string) {
    super(fd, null, vmode);
  }

  override write(string: string | Uint8Array): number {
    const buffer = typeof string === "string" ? new TextEncoder().encode(string) : string;
    let n = 0;
    while (n < buffer.length) {
      n += getFs().writeSync(this.fd, buffer, n, buffer.length - n, null);
    }
    return n;
  }

  override async readAsync(length?: null): Promise<string | Uint8Array>;
  override async readAsync(length: number): Promise<Uint8Array | null>;
  override async readAsync(length?: number | null): Promise<string | Uint8Array | null> {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (length == null || total < length) {
      const chunk = new Uint8Array(length == null ? 65536 : length - total);
      const read = await getFs().readAsync(this.fd, chunk, 0, chunk.length, null);
      if (read === 0) break;
      chunks.push(chunk.subarray(0, read));
      total += read;
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    if (length == null) return new TextDecoder().decode(bytes);
    return total === 0 && length > 0 ? null : bytes;
  }
}

/**
 * `rb_io_s_pipe` (`vendor/ruby/v3.3.11/io.c:11828`) over `pipe(2)`: a reader and
 * a writer whose descriptors a `Process.fork` child inherits, where the ends
 * `IO.pipe` answers share a buffer in one process's heap.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbPipe(): [IO, IO] {
  const [read, write] = pipe2();
  return [new ForkPipeIO(read, "r"), new ForkPipeIO(write, "w")];
}
