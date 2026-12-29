import type {} from "@blazetrails/vitest-matchers";
import { rbInspect } from "@blazetrails/ruby-compat";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";

import { Encryptor } from "../lib/index.js";

describe("Rack::Session", () => {
  describe("with an encryptor", () => {
    const secret = ".".repeat(64);
    const encryptor = new Encryptor(secret);

    const testSessionCookie = (value: object, cookie: string) => {
      it(`decrypts the cookie to produce ${rbInspect(value)}`, () => {
        expect(encryptor.decrypt(cookie)).toEqualRuby(value);
      });

      it(`encrypts and decrypts ${rbInspect(value)} round-trip`, () => {
        const encrypted = encryptor.encrypt(value);
        expect(encryptor.decrypt(encrypted)).toEqualRuby(value);
      });
    };

    testSessionCookie(
      {},
      "AbGjZyIjUxHlH1vpbU0yDc8N8MB0SV723Fj2uGYWrXxHuh99KpUiavHdw2gG1IW7e2OISpZetJzALqc_LxtVigllj9HZ7mzF1KvHPabLvfJcJ0gB_MqHGTKUMPlsSs9L9frJJuazsd1aW-7C33LB6Eg=",
    );
    testSessionCookie(
      { a: 10 },
      "AbxvYQw-Fz0HW2g6uo3uSVheVv1-QaWGtg2LSVsTYq1Sds8xNLjGDCKvwACHJN1tiBA_jOoiP64kmjZRGnTBl0pv9SqsKwaRBKnY1Q5Rkc621pVlRlr98ehyYhfJT_svoUJXCYfrWgoGO_n8zj4Cgi4=",
    );
    testSessionCookie(
      { a: 10, b: 20 },
      "ATfvdnPvcdW4ohIm7MnIdBLKwvqK4j58Rt9hQZhkifZq9IW15sDUViOMM0ClaLONci1fChW0pTuLmFxK3tQ0ch7GxiTVNqfNI1GFlC2epQr-bkuWNF0AbpC4FzBhn94RVQ1MLdd1pPaFQF6E40VvUjw=",
    );
    testSessionCookie(
      new Hash().set(Symbol.for("a"), 10).set(Symbol.for("b"), 20),
      "AV6-1fg2bphnDYJvj4B34LiDed0QLzBsxboLVerKCk2Nv9_HBaOeTOCJMrkW946IHS3HxXJ10hFrXTlHTJLn9m96SRlGODJjGTu1ltTcFpiQo-dikKvCDmuIP-4t0cxEVl2pYfgO3wexd9MrJzOKuzQ=",
    );
  });
});
