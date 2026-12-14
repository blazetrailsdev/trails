import { afterEach, describe, expect, it, vi } from "vitest";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import { Resolv } from "@blazetrails/ruby-compat";
import { stubRequest, useTestCase } from "../../test-helper.ts";
import { Location } from "../../../app/models/opengraph/location.ts";

const stubGetaddresses = (host: string, addresses: string[]) =>
  vi.spyOn(Resolv, "getaddresses").mockImplementation(async (name: string) => {
    if (name !== host) throw new Error(`unexpected Resolv.getaddresses(${name})`);
    return addresses;
  });

describe("Opengraph::LocationTest", () => {
  useTestCase();
  afterEach(() => vi.restoreAllMocks());

  it("url validations", async () => {
    expect(await new Location("https://www.example.com").isValid()).toBeTruthy();
    expect(await new Location("http://www.example.com").isValid()).toBeTruthy();

    expect(await new Location("~/etc/password").isValid()).toBeFalsy();
    expect(await new Location("ftp://speedtest.tele2.net").isValid()).toBeFalsy();
    expect(await new Location("httpfake").isValid()).toBeFalsy();
    expect(await new Location(" foo").isValid()).toBeFalsy();
    expect(await new Location("https/incorrect").isValid()).toBeFalsy();
  });

  it("private network urls", async () => {
    stubGetaddresses("www.example.com", ["172.16.0.0"]);

    const location = new Location("https://www.example.com");
    expect(await location.isValid()).toBeFalsy();
    expect(location.errors.get("url")).toEqual(["is not public"]);
  });

  it("link-local addresses are blocked", async () => {
    stubGetaddresses("metadata.internal", ["169.254.169.254"]);

    const location = new Location("https://metadata.internal");
    expect(await location.isValid()).toBeFalsy();
    expect(location.errors.get("url")).toEqual(["is not public"]);
  });

  it("IPv6 addresses mapped to IPv4 addresses are blocked", async () => {
    stubGetaddresses("metadata.internal", ["::ffff:192.168.1.1"]);

    let location = new Location("https://metadata.internal");
    expect(await location.isValid()).toBeFalsy();
    expect(location.errors.get("url")).toEqual(["is not public"]);

    stubGetaddresses("metadata.internal", ["::ffff:c0a8:0101"]);

    location = new Location("https://metadata.internal");
    expect(await location.isValid()).toBeFalsy();
    expect(location.errors.get("url")).toEqual(["is not public"]);
  });

  it("avoid reading file urls when expecting HTML", async () => {
    new Location("https://www.example.com/100gb.zip");

    expect(await new Location("http://www.example.com/video.mp4").readHtml()).toBeNull();
    expect(await new Location("http://www.example.com/archive.tar").readHtml()).toBeNull();
    expect(await new Location("https://www.example.com/large.heic").readHtml()).toBeNull();
    expect(await new Location("https://www.example.com/image.jpeg").readHtml()).toBeNull();
    expect(await new Location("https://www.example.com/malware.exe").readHtml()).toBeNull();
    expect(await new Location("https://www.example.com/massiveOS.iso").readHtml()).toBeNull();
  });

  it("read valid HTML", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "<body>ok<body>",
      headers: { "content-type": "text/html" },
    });

    const location = new Location("https://www.example.com");
    expect(await location.readHtml()).toBe("<body>ok<body>");
  });

  it("read ignores invalid responses", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "too large",
      headers: { "content-length": String(Numeric.gigabytes(1)), "content-type": "text/html" },
    });

    const location = new Location("https://www.example.com");
    expect(await location.readHtml()).toBeNull();
  });
});
