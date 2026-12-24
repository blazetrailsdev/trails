import "../helper.js";
import "@blazetrails/date";
import { describe, expect, it } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { Client } from "../../lib/client.js";
import { OP, buildReply, fakeMemcached } from "../utils/memcached-mock.js";

describe("raw reads with flags the server sends unasked", () => {
  const payload = Marshal.dump("deserialized");

  it("returns the stored bytes from every raw read", async () => {
    const flags = Buffer.from([0, 0, 0, 1]);
    const { address } = await fakeMemcached((socket, request) => {
      if (request.opcode === OP.NOOP) socket.write(buildReply(request));
      else socket.write(buildReply(request, 0, Buffer.from(payload), request.key, flags));
    });
    const dc = new Client(address, { socketTimeout: 1 });
    const raw = { raw: true };

    expect(await dc.get("k", raw)).toEqual(payload);
    expect(await dc.gat("k", 60, raw)).toEqual(payload);
    expect((await dc.getCas("k", raw))[0]).toEqual(payload);
    expect((await dc.getWithMetadata("k", raw)).value).toEqual(payload);
    expect((await dc.getMultiCas("k", "j", { reqOptions: raw }))!.get("k")![0]).toEqual(payload);
    expect(await dc.getMulti("k", "j", { reqOptions: raw })).toEqual(
      new Map([
        ["k", payload],
        ["j", payload],
      ]),
    );

    expect(await dc.get("k")).toBe("deserialized");
    await dc.close();
  });
});
