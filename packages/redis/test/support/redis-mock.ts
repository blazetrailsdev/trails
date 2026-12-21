import type { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { createServer, type Server as NetServer, type Socket } from "node:net";
import { createServer as createTlsServer } from "node:tls";

export type Reply = string | unknown[] | Record<string, unknown> | null | "exit" | "close";
export type Commands = Record<string, (...argv: string[]) => Reply>;

export interface MockOptions {
  host?: string;
  concurrent?: boolean;
  ssl?: boolean;
  sslParams?: Record<string, unknown>;
}

export class Session {
  private buffer = Buffer.alloc(0);
  private chunks: Buffer[] = [];
  private buffered = 0;
  private waiters: (() => void)[] = [];
  private ended = false;

  constructor(readonly socket: Socket) {
    socket.on("data", (chunk: Buffer) => {
      this.chunks.push(chunk);
      this.buffered += chunk.length;
      this.wake();
    });
    socket.on("close", () => {
      this.ended = true;
      this.wake();
    });
    socket.on("end", () => {
      this.ended = true;
      this.wake();
    });
    socket.on("error", () => {
      this.ended = true;
      this.wake();
    });
  }

  async gets(): Promise<string | null> {
    for (;;) {
      this.flatten();
      const index = this.buffer.indexOf("\n");
      if (index >= 0) return this.take(index + 1);
      if (this.ended) return null;
      await this.wait();
    }
  }

  async read(bytes: number): Promise<string | null> {
    while (this.buffered < bytes) {
      if (this.ended) return null;
      await this.wait();
    }
    this.flatten();
    return this.take(bytes);
  }

  write(data: string): void {
    this.socket.write(data);
  }

  close(): void {
    this.socket.destroy();
  }

  private take(bytes: number): string {
    const out = this.buffer.subarray(0, bytes).toString("binary");
    this.buffer = this.buffer.subarray(bytes);
    this.buffered -= bytes;
    return out;
  }

  private flatten(): void {
    if (this.chunks.length === 0) return;
    this.buffer = Buffer.concat([this.buffer, ...this.chunks.splice(0)]);
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private wake(): void {
    for (const resolve of this.waiters.splice(0)) resolve();
  }
}

export class Server {
  private server: NetServer;
  private connectionEvent: "connection" | "secureConnection";
  private concurrent: boolean;
  private host: string;
  private sessions = new Set<Session>();
  private threads = new Set<Promise<unknown>>();

  constructor(options: MockOptions = {}) {
    if (options.ssl) {
      const { cert, key } = (options.sslParams ?? {}) as {
        cert?: InstanceType<typeof OpenSSL.X509.Certificate>;
        key?: InstanceType<typeof OpenSSL.PKey.RSA>;
      };
      this.server = createTlsServer({ cert: cert?.toPem(), key: key?.toPem() });
      this.connectionEvent = "secureConnection";
    } else {
      this.server = createServer();
      this.connectionEvent = "connection";
    }
    this.host = options.host ?? "127.0.0.1";
    this.concurrent = options.concurrent ?? false;
  }

  port(): number {
    return (this.server.address() as { port: number }).port;
  }

  async start(block: (session: Session) => unknown): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, this.host, resolve));
    this.run(block);
  }

  async shutdown(): Promise<void> {
    this.server.close();
    for (const session of this.sessions) session.close();
    await Promise.all(this.threads);
  }

  run(block: (session: Session) => unknown): void {
    let queue = Promise.resolve();
    this.server.on(this.connectionEvent, (socket: Socket) => {
      const session = new Session(socket);
      this.sessions.add(session);
      const serve = async () => {
        try {
          return await block(session);
        } catch (ex) {
          const error = ex as Error;
          console.warn(`Error running mock server: ${error.constructor.name}: ${error.message}`);
          console.warn(error.stack);
        } finally {
          session.close();
          this.sessions.delete(session);
        }
      };
      const thread = this.concurrent
        ? serve()
        : (queue = queue.then(async () => {
            if ((await serve()) === "exit") this.server.close();
          }));
      const owned: Promise<unknown> = thread.finally(() => this.threads.delete(owned));
      this.threads.add(owned);
    });
  }
}

export const RedisMock = {
  async startWithHandler(
    blk: (session: Session) => unknown,
    options: MockOptions,
    block: (port: number) => unknown,
  ): Promise<unknown> {
    const server = new Server(options);
    try {
      await server.start(blk);
      return await block(server.port());
    } finally {
      await server.shutdown();
    }
  },

  writeRespValue(session: Session, value: unknown, protocol = 3): void {
    if (Array.isArray(value)) {
      session.write(`*${value.length}\r\n`);
      for (const element of value) RedisMock.writeRespValue(session, element, protocol);
    } else if (value != null && typeof value === "object") {
      const entries = Object.entries(value);
      session.write(protocol >= 3 ? `%${entries.length}\r\n` : `*${entries.length * 2}\r\n`);
      for (const [key, val] of entries) {
        RedisMock.writeRespValue(session, key, protocol);
        RedisMock.writeRespValue(session, val, protocol);
      }
    } else if (value == null) {
      session.write(protocol >= 3 ? "_\r\n" : "$-1\r\n");
    } else {
      const str = String(value);
      session.write(`$${Buffer.byteLength(str)}\r\n${str}\r\n`);
    }
  },

  start(
    commands: Commands,
    options: MockOptions,
    blk: (port: number) => unknown,
  ): Promise<unknown> {
    const handler = async (session: Session) => {
      let protocol = 2;
      let line: string | null;
      while ((line = await session.gets()) != null) {
        const argv: string[] = [];
        const count = parseInt(line.slice(1, -2), 10) || 0;
        for (let i = 0; i < count; i++) {
          const bytes = parseInt((await session.gets())!.slice(1, -2), 10) || 0;
          argv.push((await session.read(bytes))!);
          await session.read(2);
        }

        const command = argv.shift();

        if (command?.toUpperCase() === "HELLO" && !("hello" in commands)) {
          if (/^\d+$/.test(argv[0] ?? "")) protocol = parseInt(argv[0], 10);
          const authIdx = argv.findIndex((a) => a.toUpperCase() === "AUTH");
          if (authIdx >= 0 && commands.auth) commands.auth(argv[authIdx + 1], argv[authIdx + 2]);
          session.write("+OK\r\n");
          continue;
        }

        const blk = commands[command!.toLowerCase()] ?? (() => "+OK");

        const response = blk(...argv) ?? "close";

        if (response === "exit") return "exit";
        if (response === "close") return "close";
        if (typeof response === "object") {
          RedisMock.writeRespValue(session, response, protocol);
        } else {
          session.write(response);
          if (!response.endsWith("\r\n")) session.write("\r\n");
        }
      }
    };

    return RedisMock.startWithHandler(handler, options, blk);
  },
};
