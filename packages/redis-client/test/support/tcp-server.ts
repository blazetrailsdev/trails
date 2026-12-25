import { Socket } from "@blazetrails/ruby-compat/socket";
import { type AddressInfo, createServer, type Socket as NetSocket } from "node:net";

export class TCPServer {
  private constructor(
    readonly port: number,
    private readonly server: ReturnType<typeof createServer>,
    private readonly sockets: NetSocket[],
  ) {}

  static async open(
    onAccept: (session: Socket) => unknown = () => null,
    raw: (socket: NetSocket) => unknown = (socket) => onAccept(new Socket(socket)),
  ): Promise<TCPServer> {
    const sockets: NetSocket[] = [];
    const server = createServer((socket) => {
      sockets.push(socket);
      socket.on("error", () => null);
      void Promise.resolve(raw(socket)).catch(() => socket.destroy());
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return new TCPServer((server.address() as AddressInfo).port, server, sockets);
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise((resolve) => this.server.close(resolve));
  }
}
