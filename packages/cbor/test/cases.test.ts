import { describe, expect, it } from "vitest";
import { rbEqual } from "@blazetrails/ruby-compat";
import { CBOR as MessagePack } from "../lib/index.js";

const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (h) => parseInt(h, 16));

describe("MessagePack", () => {
  const CASES = hex(
    "f4f5f60000000000000000002020202020187f187f18ff19ffff1affffffff381f381f387f397fff3a7ffffffff90000f98000f93c00f9bc00616161616161606060810081008100808080a0a0a0a161611861a161611861a161611861818081816161",
  );
  const CASES_JSON =
    '[false,true,null,0,0,0,0,0,0,0,0,0,-1,-1,-1,-1,-1,127,127,255,65535,4294967295,-32,-32,-128,-32768,-2147483648,0.0,-0.0,1.0,-1.0,"a","a","a","","","",[0],[0],[0],[],[],[],{},{},{},{"a":97},{"a":97},{"a":97},[[]],[["a"]]]';
  const CASES_INDEFINITE = hex(
    "f4f5f60000000000000000002020202020187f187f18ff19ffff1affffffff381f381f387f397fff3a7ffffffff90000f98000f93c00f9bc00616161616161606060810081008100808080a0a0a0a161611861a161611861a161611861818081816161",
  );

  it("compare with json", () => {
    const ms: unknown[] = [];
    new MessagePack.Unpacker().feedEach(CASES, (m) => {
      ms.push(m);
    });

    const js = JSON.parse(CASES_JSON) as unknown[];

    ms.forEach((m, i) => {
      expect(rbEqual(m, js[i])).toBe(true);
    });
  });

  it("compare with compat", () => {
    const ms: unknown[] = [];
    new MessagePack.Unpacker().feedEach(CASES, (m) => {
      ms.push(m);
    });

    const cs: unknown[] = [];
    new MessagePack.Unpacker().feedEach(CASES_INDEFINITE, (c) => {
      cs.push(c);
    });

    ms.forEach((m, i) => {
      expect(rbEqual(m, cs[i])).toBe(true);
    });
  });
});
