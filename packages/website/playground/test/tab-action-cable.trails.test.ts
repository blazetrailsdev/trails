import { describe, expect, it } from "vitest";
import { ClientSocket, TAB_PORT } from "@blazetrails/browser-runtime/actioncable/client-socket.ts";
import { WebSocket } from "@blazetrails/browser-runtime/actioncable/web-socket.ts";
import { TabSocket } from "@blazetrails/browser-runtime/tab-socket.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function pair() {
  const events: unknown[][] = [];
  const target = {
    onOpen: () => events.push(["open"]),
    onMessage: (data: unknown) => events.push(["message", data]),
    onError: (message: string) => events.push(["error", message]),
    onClose: (reason: string, code: number) => events.push(["close", reason, code]),
  };
  let server: WebSocket | null = null;
  const client = new TabSocket(
    "ws://localhost/preview/0/cable",
    ["actioncable-v1-json", "actioncable-unsupported"],
    (port, url, protocols) => {
      const env = {
        REQUEST_METHOD: "GET",
        HTTP_HOST: "localhost",
        REQUEST_URI: new URL(url).pathname,
        HTTP_SEC_WEBSOCKET_PROTOCOL: protocols.join(", "),
        [TAB_PORT]: port,
      };
      server = new WebSocket(env, target, null);
    },
  );
  return { client, server: server!, events };
}

describe("tab Action Cable transport", () => {
  it("is possible only for a request the runtime marks as a tab upgrade", () => {
    const target = { onOpen() {}, onMessage() {}, onError() {}, onClose() {} };
    expect(new WebSocket({ REQUEST_METHOD: "GET" }, target, null).isPossible()).toBeNull();
    const { port1 } = new MessageChannel();
    const socket = new WebSocket({ [TAB_PORT]: port1 }, target, null);
    expect(socket.isPossible()).toBeInstanceOf(ClientSocket);
    port1.close();
  });

  it("opens, negotiates the protocol and carries messages both ways", async () => {
    const { client, server, events } = pair();
    const received: unknown[] = [];
    client.onmessage = (e) => received.push((e as MessageEvent).data);
    expect(server.rackResponse()).toEqual([-1, {}, []]);
    expect(server.isAlive()).toBe(true);
    expect(server.protocol).toBe("actioncable-v1-json");
    await tick();
    expect(client.readyState).toBe(TabSocket.OPEN);
    expect(client.protocol).toBe("actioncable-v1-json");

    expect(server.transmit('{"type":"welcome"}')).toBe(true);
    client.send('{"command":"subscribe"}');
    await tick();
    expect(received).toEqual(['{"type":"welcome"}']);
    expect(events).toEqual([["open"], ["message", '{"command":"subscribe"}']]);
    client.close();
  });

  it("closes the client when the server closes, and rejects a bad code", async () => {
    const { client, server, events } = pair();
    let closed: CloseEvent | null = null;
    client.onclose = (e) => (closed = e as CloseEvent);
    server.rackResponse();
    expect(() => server.close(1001)).toThrow(
      "Failed to execute 'close' on WebSocket: The code must be either 1000, or between 3000 and 4999. 1001 is neither.",
    );
    server.close(1000, "bye");
    expect(server.isAlive()).toBe(false);
    expect(server.transmit("late")).toBe(false);
    await tick();
    expect(client.readyState).toBe(TabSocket.CLOSED);
    expect(closed!.reason).toBe("bye");
    expect(events.at(-1)).toEqual(["close", "bye", 1000]);
  });

  it("tells the server when the client closes", async () => {
    const { client, server, events } = pair();
    server.rackResponse();
    await tick();
    client.close(1000, "leaving");
    await tick();
    expect(server.isAlive()).toBe(false);
    expect(events.at(-1)).toEqual(["close", "leaving", 1000]);
  });
});
