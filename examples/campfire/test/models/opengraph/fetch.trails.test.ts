import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { URI } from "@blazetrails/ruby-compat/uri";
import { useTestCase } from "../../test-helper.ts";
import { Fetch } from "../../../app/models/opengraph/fetch.ts";

type URL = Parameters<Fetch["fetchDocument"]>[0];

describe("Opengraph::Fetch (trails)", () => {
  useTestCase();

  it("stops reading a body as soon as it runs over the size limit", async () => {
    let sent = 0;
    let closed = false;
    const chunk = Buffer.alloc(64 * 1024, "x");
    const server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html", Connection: "close" });
      const pump = () => {
        while (!closed && sent < 64 * Fetch.MAX_BODY_SIZE) {
          sent += chunk.length;
          if (!response.write(chunk)) return void response.once("drain", pump);
        }
        response.end();
      };
      response.socket!.once("close", () => (closed = true));
      pump();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    try {
      const url = URI.parse(`http://127.0.0.1:${port}/`) as URL;
      expect(await new Fetch().fetchDocument(url, { ip: "127.0.0.1" })).toBeNull();
      await expect.poll(() => closed).toBe(true);
      expect(sent).toBeLessThan(8 * Fetch.MAX_BODY_SIZE);
    } finally {
      closed = true;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30_000);
});
