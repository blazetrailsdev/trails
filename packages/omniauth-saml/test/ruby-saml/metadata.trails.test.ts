import { Nokogiri, XML } from "@blazetrails/nokogiri";
import { File } from "@blazetrails/ruby-compat/file";
import { describe, expect, it } from "vitest";
import { Metadata } from "../../lib/ruby-saml/metadata.js";
import { Settings } from "../../lib/ruby-saml/settings.js";
import "../helper.js";
import { OTHER, SP } from "../support/messages.js";

const NS = { md: "urn:oasis:names:tc:SAML:2.0:metadata", ds: "http://www.w3.org/2000/09/xmldsig#" };
const REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";
const POST = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
const SCHEMA = decodeURIComponent(
  new URL("../fixtures/schemas/saml-schema-metadata-2.0.xsd", import.meta.url).pathname,
);

const BASE = {
  spEntityId: "https://sp.example.com/?a=1&b=2",
  assertionConsumerServiceUrl: 'https://sp.example.com/callback?q="1"',
  singleLogoutServiceUrl: "https://sp.example.com/slo",
};

function generate(options: Record<string, unknown> = {}, configure?: (settings: Settings) => void) {
  const settings = new Settings({ ...BASE, ...options });
  configure?.(settings);
  const document = Nokogiri.XML(new Metadata().generate(settings));
  const schema = File.open(SCHEMA, "r", (file) => XML.Schema(file));
  expect(schema.validate(document)).toEqual([]);
  const all = (path: string) => [...document.xpath(`//md:${path}`, NS)] as unknown as Element[];
  return { all, attribute: (path: string, name: string) => all(path)[0]?.getAttribute(name) };
}

describe("OneLogin::RubySaml::Metadata", () => {
  it("names the service provider", () => {
    const { attribute } = generate({ nameIdentifierFormat: "urn:f&g" });
    expect(attribute("EntityDescriptor", "entityID")).toBe(BASE.spEntityId);
    expect(attribute("AssertionConsumerService", "Location")).toBe(
      BASE.assertionConsumerServiceUrl,
    );
    expect(attribute("AssertionConsumerService", "Binding")).toBe(POST);
  });

  it("announces the logout service", () => {
    const service = (options: Record<string, unknown>) => {
      const { attribute } = generate(options);
      return ["Binding", "Location", "ResponseLocation"].map((name) =>
        attribute("SingleLogoutService", name),
      );
    };
    const url = BASE.singleLogoutServiceUrl;
    expect(service({})).toEqual([REDIRECT, url, url]);
    expect(service({ singleLogoutServiceBinding: "post" })).toEqual([POST, url, url]);
    const old = "https://sp.example.com/old";
    expect(
      service({
        singleLogoutServiceUrl: null,
        singleLogoutServiceBinding: null,
        assertionConsumerLogoutServiceUrl: old,
        assertionConsumerLogoutServiceBinding: POST,
      }),
    ).toEqual([POST, old, old]);
    expect(generate({ singleLogoutServiceUrl: null }).all("SingleLogoutService")).toEqual([]);
  });

  it("lists its certificates, for encryption only when that is wanted", () => {
    const certificates = {
      certificate: SP.cert.toPem(),
      certificateNew: OTHER.cert.toPem(),
      privateKey: SP.key.toPem(),
    };
    const uses = (security: object) => {
      const { all } = generate({ ...certificates, security });
      return all("KeyDescriptor").map((node) => [
        node.getAttribute("use"),
        [SP, OTHER].findIndex(({ cert }) =>
          cert
            .toPem()
            .replace(/\s/g, "")
            .includes((node as never as { text(): string }).text()),
        ),
      ]);
    };
    const signing = [
      ["signing", 0],
      ["signing", 1],
    ];
    expect(uses({})).toEqual(signing);
    expect(uses({ wantAssertionsEncrypted: true })).toEqual([
      ...signing,
      ["encryption", 0],
      ["encryption", 1],
    ]);
  });

  it("lists the requested attributes", () => {
    const { all, attribute } = generate({}, ({ attributeConsumingService: service }) => {
      service.serviceName("Needs <these>");
      service.addAttribute({ name: "email", nameFormat: "urn:f", friendlyName: "Email & more" });
      service.addAttribute({ name: "role", isRequired: true, attributeValue: ["a", "b"] });
    });
    expect(attribute("AttributeConsumingService", "index")).toBe("1");
    expect(
      all("RequestedAttribute").map((node) =>
        ["Name", "NameFormat", "FriendlyName", "isRequired"].map((name) => node.getAttribute(name)),
      ),
    ).toEqual([
      ["email", "urn:f", "Email & more", "false"],
      ["role", null, null, "true"],
    ]);
  });
});
