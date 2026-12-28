import { XML, type Document, type Node } from "@blazetrails/nokogiri";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { File } from "@blazetrails/ruby-compat/file";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Settings } from "./settings.js";
import { ValidationError } from "./validation-error.js";

const SCHEMA = decodeURIComponent(
  new URL("./schemas/saml-schema-protocol-2.0.xsd", import.meta.url).pathname,
);
const BASE64_FORMAT = /^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const INFLATE_CHUNK = 256;

let schema: InstanceType<typeof XML.Schema> | null = null;

/** @noRailsEquivalent PERMANENT */
export class SamlMessage {
  static readonly ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";
  static readonly PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
  static readonly DSIG = "http://www.w3.org/2000/09/xmldsig#";
  static readonly XENC = "http://www.w3.org/2001/04/xmlenc#";
  static readonly SAML_NAMESPACES = {
    p: SamlMessage.PROTOCOL,
    a: SamlMessage.ASSERTION,
    ds: SamlMessage.DSIG,
    xenc: SamlMessage.XENC,
  };

  static schema(): InstanceType<typeof XML.Schema> {
    return (schema ??= File.open(SCHEMA, "r", (file) => XML.Schema(file)));
  }

  protected xpathMatch(node: Document | Node | null, path: string): Node[] {
    if (node == null) return [];
    return node.xpath(path, SamlMessage.SAML_NAMESPACES).toA();
  }

  protected xpathFirst(node: Document | Node | null, path: string): Node | null {
    return this.xpathMatch(node, path)[0] ?? null;
  }

  protected messageNode(document: Document): Node | null {
    return this.xpathFirst(
      document,
      "/p:AuthnRequest | /p:Response | /p:LogoutResponse | /p:LogoutRequest",
    );
  }

  protected isValidSaml(xml: Document, soft: boolean): boolean {
    const [schemaError] = SamlMessage.schema().validate(xml);
    if (schemaError === undefined) return true;
    if (soft) return false;

    const message = typeof schemaError === "string" ? schemaError : schemaError.message;
    throw new ValidationError(`${message}\n\n${xml.toString()}`);
  }

  protected decodeRawSaml(saml: string, settings: Settings | null): string {
    if (typeof saml !== "string") throw new ValidationError("SAML Message is not a string");

    settings ??= new Settings();
    const maxBytesize = settings.messageMaxBytesize;
    if (new TextEncoder().encode(saml).length > maxBytesize) {
      throw new ValidationError(
        `Encoded SAML Message exceeds ${maxBytesize} bytes, so was rejected`,
      );
    }

    if (!this.isBase64Encoded(saml)) return saml;

    const decoded = Base64.decode64(saml);
    let message: Uint8Array;
    try {
      message = this.inflate(decoded, maxBytesize);
    } catch (e) {
      if (!(e instanceof Zlib.Error)) throw e;
      message = decoded;
    }

    if (message.length > maxBytesize) this.tooLarge(maxBytesize);

    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(message);
    } catch {
      throw new ValidationError("XML load failed: SAML Message is not valid UTF-8");
    }
  }

  private tooLarge(maxBytesize: number): never {
    throw new ValidationError(`SAML Message exceeds ${maxBytesize} bytes, so was rejected`);
  }

  private isBase64Encoded(string: string): boolean {
    return BASE64_FORMAT.test(string.replace(/\\r|\\n|\s/g, ""));
  }

  private inflate(deflated: Uint8Array, maxBytesize: number): Uint8Array {
    const zstream = new Zlib.Inflate(-Zlib.MAX_WBITS);
    const chunks: Uint8Array[] = [];
    let bytesize = 0;
    for (let at = 0; at < deflated.length; at += INFLATE_CHUNK) {
      const chunk = zstream.inflate(deflated.subarray(at, at + INFLATE_CHUNK));
      bytesize += chunk.length;
      if (bytesize > maxBytesize) this.tooLarge(maxBytesize);
      chunks.push(chunk);
    }

    const message = new Uint8Array(bytesize);
    let at = 0;
    for (const chunk of chunks) {
      message.set(chunk, at);
      at += chunk.length;
    }
    return message;
  }
}
