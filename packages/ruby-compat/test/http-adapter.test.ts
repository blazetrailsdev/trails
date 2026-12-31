import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { getHttpAsync } from "../lib/http-adapter.js";

describe("the Node HTTP adapter", () => {
  it("delivers an upgrade request to the server's upgrade listener with its socket and head", async () => {
    const http = await getHttpAsync();
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end("ordinary");
    });
    const upgraded = new Promise<{ url: string | undefined; head: string }>((resolve) => {
      server.on("upgrade", (req, socket, head) => {
        resolve({ url: req.url, head: Buffer.from(head).toString() });
        socket.end("taken");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;

    const reply = await new Promise<string>((resolve) => {
      let text = "";
      const client = connect(port, "127.0.0.1", () => {
        client.write(
          `GET /cable HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n` +
            "Connection: Upgrade\r\nUpgrade: websocket\r\n\r\nfirst-frame",
        );
      });
      client.on("data", (chunk) => {
        text += chunk.toString();
      });
      client.on("close", () => resolve(text));
    });

    expect(await upgraded).toEqual({ url: "/cable", head: "first-frame" });
    expect(reply).toBe("taken");
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("sees a response that arrived while the event loop was blocked past the read timeout", async () => {
    const http = await getHttpAsync();
    let peer!: Socket;
    const server = createServer((socket) => void (peer = socket));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const client = await http.connect!({ host: "127.0.0.1", port });
    await expect.poll(() => peer).toBeDefined();
    const waiting = client.waitReadable(0.05);
    setImmediate(() => {
      peer.write("late");
      const until = performance.now() + 100;
      while (performance.now() < until);
    });
    expect(await waiting).toBe(true);
    client.close();
    server.close();
  });

  it("connects where the connection was accepted while the event loop was blocked past the timeout", async () => {
    const http = await getHttpAsync();
    const server = createServer((socket) => void socket.on("error", () => {}));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    for (let i = 0; i < 20; i++) {
      const connecting = http.connectSocket!({ host: "127.0.0.1", port, timeout: 0.05 });
      setImmediate(() => {
        const until = performance.now() + 100;
        while (performance.now() < until);
      });
      (await connecting).destroy();
    }
    server.close();
  });

  it("creates a server with no request listener", async () => {
    const http = await getHttpAsync();
    const server = http.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    expect(server.address()).not.toBeNull();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("closes a server that has an unanswered request with closeAllConnections", async () => {
    const http = await getHttpAsync();
    let received!: () => void;
    const request = new Promise<void>((resolve) => (received = resolve));
    const server = http.createServer(() => received());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as { port: number };
    const answer = fetch(`http://127.0.0.1:${port}/`);
    await request;
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await expect(answer).rejects.toThrow();
    await closed;
  });
});
