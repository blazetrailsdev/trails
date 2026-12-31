import { describe, expect, it } from "vitest";

import { Digest } from "../lib/digest.js";
import { OpenSSL } from "../lib/openssl.js";
import { RuntimeError } from "../lib/runtime-error.js";

describe("OpenSSL::Digest", () => {
  it("seats constants distinct from Digest's, each named by its own path", () => {
    for (const algorithm of ["MD5", "SHA1", "SHA256"] as const) {
      expect(OpenSSL.Digest[algorithm]).not.toBe(Digest[algorithm]);
      expect(OpenSSL.Digest[algorithm].name).toBe(`OpenSSL::Digest::${algorithm}`);
      expect(OpenSSL.Digest[algorithm].hexdigest("abc")).toBe(Digest[algorithm].hexdigest("abc"));
    }
  });

  it("raises at OpenSSL::Digest.new for an unknown algorithm", () => {
    expect(() => OpenSSL.Digest.new("nope")).toThrow(
      new RuntimeError("Unsupported digest algorithm (nope)."),
    );
  });

  it("OpenSSL::Random.random_bytes answers that many bytes, different each call", () => {
    const bytes = OpenSSL.Random.randomBytes(16);
    expect(bytes.length).toBe(16);
    expect(OpenSSL.Random.randomBytes(16).toString("hex")).not.toBe(bytes.toString("hex"));
  });
});

describe("OpenSSL::SSL::SSLContext", () => {
  it("set_params options is Ruby's unsigned DEFAULT_PARAMS value", () => {
    const context = new OpenSSL.SSL.SSLContext();
    expect(context.options).toBe(OpenSSL.SSL.OP_ALL);
    context.setParams();
    expect(context.options).toBe(0x80020050);
  });

  it("set_params hands min_version and ssl_version to the handshake as protocol bounds", async () => {
    const context = new OpenSSL.SSL.SSLContext();
    context.setParams({ minVersion: "TLS1_2", verifyMode: OpenSSL.SSL.VERIFY_NONE });
    expect(await context._setup()).toMatchObject({
      ca: [],
      defaultPaths: false,
      minVersion: "TLSv1.2",
    });

    const pinned = new OpenSSL.SSL.SSLContext();
    pinned.setParams({ sslVersion: "TLSv1_2", verifyMode: OpenSSL.SSL.VERIFY_NONE });
    expect(await pinned._setup()).toMatchObject({
      ca: [],
      defaultPaths: false,
      minVersion: "TLSv1.2",
      maxVersion: "TLSv1.2",
    });
  });

  it("ssl_version= raises ArgumentError for an unknown method", () => {
    const context = new OpenSSL.SSL.SSLContext();
    expect(() => (context.sslVersion = "TLSv9")).toThrow("unknown SSL method `TLSv9'");
  });
});

describe("OpenSSL::X509::Name", () => {
  it("parse encodes C as a PrintableString and CN as a UTF8String", () => {
    const der = OpenSSL.X509.Name.parse("/C=US/CN=x").toDer();
    expect([...der.slice(11, 13)]).toEqual([0x13, 2]);
    expect(der.at(-3)).toBe(0x0c);
  });

  const named = (tag: number, ...bytes: number[]) => {
    const wrap = (type: number, ...value: number[]) => [type, value.length, ...value];
    const entry = wrap(0x30, ...wrap(0x06, 0x55, 0x04, 0x03), ...wrap(tag, ...bytes));
    return new OpenSSL.X509.Name(Uint8Array.from(wrap(0x30, ...wrap(0x31, ...entry))));
  };

  it("== compares the characters of each string type, as X509_NAME_cmp does", () => {
    expect(named(0x14, 0xe8).equals(named(0x14, 0xe9))).toBe(false);
    expect(named(0x14, 0xc8).equals(named(0x14, 0xe8))).toBe(false);
    expect(named(0x14, 0xe8).equals(named(0x0c, 0xc3, 0xa8))).toBe(true);
    expect(named(0x14, 0x41).equals(named(0x0c, 0x61))).toBe(true);
    expect(named(0x1e, 0, 0x61, 0, 0x62).equals(named(0x0c, 0x61, 0x62))).toBe(true);
    expect(named(0x1c, 0, 0, 0, 0x61).equals(named(0x13, 0x41))).toBe(true);
  });

  it("keeps the bytes of a string that is not UTF-8, and refuses a UTF8String that is not", () => {
    expect(named(0x14, 0xe8).toA()).toEqual([["CN", Uint8Array.of(0xe8), 0x14]]);
    expect(named(0x14, 0xe8).toString()).toBe("/CN=\\xE8");
    expect(named(0x1e, 0, 0x61).toString()).toBe("/CN=\\x00a");
    expect(() => named(0x0c, 0xff)).toThrow(OpenSSL.X509.NameError);
  });

  it.each([
    ["a BMPString of odd length", 0x1e, [0, 0x61, 0]],
    ["a BMPString surrogate", 0x1e, [0xd8, 0]],
    ["a surrogate pair in a BMPString", 0x1e, [0xd8, 0x3d, 0xde, 0]],
    ["a UniversalString of a bad length", 0x1c, [0, 0, 0x61]],
    ["a UniversalString surrogate", 0x1c, [0, 0, 0xd8, 0]],
    ["a UniversalString above U+10FFFF", 0x1c, [0, 0x11, 0, 0]],
    ["a UTF8String surrogate", 0x0c, [0xed, 0xa0, 0x80]],
    ["a VisibleString", 0x1a, [0x61]],
    ["an INTEGER", 0x02, [5]],
    ["a UTCTime", 0x17, [0x31]],
    ["an OCTET STRING", 0x04, [0xe8]],
  ])("refuses %s, as d2i_X509_NAME does", (_, tag, bytes) => {
    expect(() => named(tag, ...bytes)).toThrow(OpenSSL.X509.NameError);
    expect(() => new OpenSSL.X509.Name([["CN", Uint8Array.from(bytes), tag]])).toThrow(
      OpenSSL.X509.NameError,
    );
  });

  it.each([
    [0x14, [0xe8]],
    [0x13, [0xe8]],
    [0x16, [0xe8]],
    [0x0c, [0xc3, 0xa8]],
    [0x1e, [0, 0xe9]],
    [0x1e, []],
    [0x1c, [0, 1, 0xf6, 0]],
    [0x12, [0x31]],
  ])("new(to_a) keeps the name for type %i", (tag, bytes) => {
    const name = named(tag, ...bytes);
    const copy = new OpenSSL.X509.Name(name.toA());
    expect(copy.toDer()).toEqual(name.toDer());
    expect(copy.equals(name)).toBe(true);
  });

  it("reads a BIT STRING without its unused-bits byte, as to_a does", () => {
    expect(named(0x03, 0, 0x61).toA()).toEqual([["CN", "a", 3]]);
    expect(named(0x03, 3, 0x61).toA()).toEqual([["CN", "`", 3]]);
    expect(named(0x03, 7, 0xff).equals(named(0x03, 7, 0x80))).toBe(true);
    expect(named(0x03, 0, 0x60).equals(named(0x03, 5, 0x60))).toBe(false);
    expect(() => named(0x03)).toThrow(OpenSSL.X509.NameError);
    expect(() => named(0x03, 8, 0x61)).toThrow(OpenSSL.X509.NameError);
  });

  it("writes a BIT STRING with its unused-bits byte", () => {
    const der = (value: string) => [...new OpenSSL.X509.Name([["CN", value, 3]]).toDer()];
    expect(der("abcd").slice(-7)).toEqual([0x03, 5, 2, 0x61, 0x62, 0x63, 0x64]);
    expect(der("ab\0\0").slice(-5)).toEqual([0x03, 3, 1, 0x61, 0x62]);
    expect(der("\0").slice(-3)).toEqual([0x03, 1, 0]);
  });

  it("reads a SEQUENCE as the whole element, of type 16", () => {
    const name = named(0x30, 0x02, 1, 5);
    expect(name.toA()).toEqual([["CN", "0\x03\x02\x01\x05", 16]]);
    expect(new OpenSSL.X509.Name(name.toA()).toDer()).toEqual(name.toDer());
    expect(() => named(0x10, 0x30, 0)).toThrow(OpenSSL.X509.NameError);
  });

  const tlv = (tag: number, ...parts: (number | number[])[]) => {
    const value = parts.flat();
    return [tag, value.length, ...value];
  };
  const name = (...bytes: number[]) => new OpenSSL.X509.Name(Uint8Array.from(bytes));
  const oid = tlv(0x06, 0x55, 0x04, 0x03);
  const cn = (value: string) => tlv(0x30, oid, tlv(0x0c, value.charCodeAt(0)));

  it.each([
    ["a third element", tlv(0x31, tlv(0x30, oid, tlv(0x0c, 0x61), tlv(0x0c, 0x61)))],
    ["no value", tlv(0x31, tlv(0x30, oid))],
    ["an RDN that is a SEQUENCE", tlv(0x30, cn("a"))],
    ["an attribute that is a SET", tlv(0x31, tlv(0x31, oid, tlv(0x0c, 0x61)))],
    [
      "an OCTET STRING for its OID",
      tlv(0x31, tlv(0x30, tlv(0x04, 0x55, 0x04, 0x03), tlv(0x0c, 0x61))),
    ],
    ["an unended OID", tlv(0x31, tlv(0x30, tlv(0x06, 0x55, 0x84), tlv(0x0c, 0x61)))],
    ["a padded OID", tlv(0x31, tlv(0x30, tlv(0x06, 0x55, 0x80, 0x04), tlv(0x0c, 0x61)))],
  ])("refuses a name with %s", (_, rdn) => {
    expect(() => name(...tlv(0x30, rdn))).toThrow(OpenSSL.X509.NameError);
  });

  it("to_s joins the attributes of one RDN with a plus sign", () => {
    const der = tlv(0x30, tlv(0x31, cn("a"), cn("b")), tlv(0x31, cn("c")));
    expect(name(...der).toString()).toBe("/CN=a+CN=b/CN=c");
  });

  it("keeps an OID with an arc above 2**53, or a second arc above 39", () => {
    const typed = (oid: string) =>
      new OpenSSL.X509.Name(new OpenSSL.X509.Name([[oid, "a"]]).toDer());
    for (const oid of [
      "2.999.1",
      "2.48.1",
      "2.25.9007199254740993",
      "2.25.170141183460469231731687303715884105729",
    ]) {
      expect(typed(oid).toA()[0][0]).toBe(oid);
    }
    const uuid = typed("2.25.170141183460469231731687303715884105729");
    expect(uuid.equals(typed("2.25.170141183460469231731687303715884105730"))).toBe(false);
  });

  it("== compares each RDN as a set", () => {
    const one = name(...tlv(0x30, tlv(0x31, cn("a"), cn("b"))));
    const two = name(...tlv(0x30, tlv(0x31, cn("a")), tlv(0x31, cn("b"))));
    expect(one.equals(two)).toBe(false);
    expect(one.equals(name(...tlv(0x30, tlv(0x31, cn("b"), cn("a")))))).toBe(true);
    expect(two.equals(name(...tlv(0x30, tlv(0x31, cn("b")), tlv(0x31, cn("a")))))).toBe(false);
    expect(two.equals(name(...two.toDer()))).toBe(true);
  });

  it("new encodes text as UTF-8 for every string type", () => {
    expect([...new OpenSSL.X509.Name([["CN", "é", 0x14]]).toDer()].slice(-4)).toEqual([
      0x14, 2, 0xc3, 0xa9,
    ]);
  });
});

describe("OpenSSL::X509::Extension", () => {
  it.each([
    ["an unterminated OID", [0x30, 5, 6, 3, 0x81, 0x82, 0x83], "0......"],
    ["a padded OID", [0x30, 5, 6, 3, 0x2a, 0x80, 4], "0...*.."],
    ["an empty OID", [0x30, 2, 6, 0], "0..."],
    ["an element that is not an OID", [0x30, 3, 4, 1, 0x61], "0...a"],
    ["no SEQUENCE", [4, 1, 0x61], "..a"],
  ])("value prints the bytes of an extendedKeyUsage with %s", (_, bytes, printed) => {
    const extension = new OpenSSL.X509.Extension("extendedKeyUsage", Uint8Array.from(bytes));
    expect(extension.value).toBe(printed);
  });
});

describe("OpenSSL::X509::Store with a malformed extension", () => {
  const { X509, PKey } = OpenSSL;
  const [rootKey, midKey, leafKey] = [1, 2, 3].map(() => PKey.EC.generate("prime256v1"));
  type Ext = [string, number[]];
  const CA: Ext = ["basicConstraints", [0x30, 3, 1, 1, 0xff]];
  const issue = (
    subject: string,
    issuer: string,
    key: typeof rootKey,
    signer: typeof rootKey,
    ...extensions: Ext[]
  ) => {
    const cert = new X509.Certificate();
    cert.version = 2;
    cert.serial = 1;
    cert.subject = X509.Name.parse(subject);
    cert.issuer = X509.Name.parse(issuer);
    cert.notBefore = new Date(0);
    cert.notAfter = new Date(4e12);
    cert.publicKey = key;
    for (const [oid, bytes] of extensions) {
      cert.addExtension(new X509.Extension(oid, Uint8Array.from(bytes)));
    }
    cert.sign(signer, "SHA256");
    return new X509.Certificate(cert.toDer());
  };
  const verify = (
    root: InstanceType<typeof X509.Certificate>,
    ...[leaf, mid]: InstanceType<typeof X509.Certificate>[]
  ) => {
    const store = new X509.Store();
    store.addCert(root);
    return [store.verify(leaf, mid === undefined ? [] : [mid]), store.error];
  };
  const root = issue("/CN=r", "/CN=r", rootKey, rootKey, CA);

  it("verifies the same chains when they are well formed", () => {
    const mid = issue("/CN=i", "/CN=r", midKey, rootKey, CA, ["keyUsage", [3, 2, 1, 6]]);
    expect(verify(root, issue("/CN=l", "/CN=i", leafKey, midKey), mid)).toEqual([true, 0]);
    const leaf = issue("/CN=l", "/CN=r", leafKey, rootKey, ["basicConstraints", [0x30, 0]]);
    expect(verify(root, leaf)).toEqual([true, 0]);
    expect(leaf.extensions[0].value).toBe("CA:FALSE");
  });

  it.each<[string, number[], string]>([
    ["basicConstraints", [4, 0], ".."],
    ["basicConstraints", [0x31, 0], "1."],
    ["basicConstraints", [], ""],
    ["basicConstraints", [0x30, 4, 1, 2, 0, 0xff], "0....."],
    ["basicConstraints", [0x31, 3, 1, 1, 0xff], "1...."],
    ["basicConstraints", [4, 3, 1, 1, 0xff], "....."],
    ["basicConstraints", [0x30, 6, 1, 1, 0xff, 4, 1, 0], "0......."],
    ["basicConstraints", [0x30, 2, 1, 0], "0..."],
    ["basicConstraints", [0x30, 6, 1, 1, 0xff, 2, 1, 0xff], "CA:TRUE, pathlen:-1"],
    ["keyUsage", [4, 2, 1, 6], "...."],
    ["keyUsage", [3, 2, 0, 0], "...."],
    ["extendedKeyUsage", [0x30, 8, 6, 5, 0x67, 0x81, 5, 8, 3], "0...g...."],
    ["subjectKeyIdentifier", [3, 1, 1], "..."],
    ["subjectAltName", [0x31, 3, 0x82, 1, 0x61], "1...a"],
  ])("refuses %s %j on a leaf, an intermediate and a root", (oid, bytes, printed) => {
    const bad: Ext = [oid, bytes];
    const asCa = oid === "basicConstraints" ? [bad] : [CA, bad];
    const leaf = issue("/CN=l", "/CN=r", leafKey, rootKey, bad);
    expect(leaf.extensions[0].value).toBe(printed);
    expect(verify(root, leaf)).toEqual([false, 20]);
    const mid = issue("/CN=i", "/CN=r", midKey, rootKey, ...asCa);
    expect(verify(root, issue("/CN=l", "/CN=i", leafKey, midKey), mid)).toEqual([false, 20]);
    const badRoot = issue("/CN=s", "/CN=s", midKey, midKey, ...asCa);
    expect(verify(badRoot, issue("/CN=l", "/CN=s", leafKey, midKey))).toEqual([false, 20]);
    expect(verify(badRoot, badRoot)).toEqual([false, 20]);
  });
});

describe("OpenSSL::X509::Certificate", () => {
  it("refuses an extension with a padded OID", () => {
    const key = OpenSSL.PKey.EC.generate("prime256v1");
    const cert = new OpenSSL.X509.Certificate();
    cert.version = 2;
    cert.serial = 1;
    cert.subject = cert.issuer = OpenSSL.X509.Name.parse("/CN=x");
    cert.notBefore = cert.notAfter = new Date(0);
    cert.publicKey = key;
    cert.addExtension(new OpenSSL.X509.Extension("1.2.3.4", Uint8Array.of(4, 0)));
    cert.sign(key, "SHA256");
    const der = cert.toDer();
    expect(new OpenSSL.X509.Certificate(der).extensions[0].oid).toBe("1.2.3.4");
    const at = der.findIndex(
      (_, i) => der[i] === 6 && der[i + 1] === 3 && der[i + 2] === 0x2a && der[i + 3] === 3,
    );
    const padded = Uint8Array.from(der);
    padded[at + 3] = 0x80;
    expect(() => new OpenSSL.X509.Certificate(padded)).toThrow(OpenSSL.X509.CertificateError);
  });

  it("public_key raises when there is no key it can read", () => {
    expect(() => new OpenSSL.X509.Certificate().publicKey).toThrow(
      new OpenSSL.X509.CertificateError("decode error"),
    );
  });
});

describe("OpenSSL::X509::ExtensionFactory", () => {
  const aki = (factory: InstanceType<typeof OpenSSL.X509.ExtensionFactory>, ...args: unknown[]) =>
    factory.createExtension("authorityKeyIdentifier", ...(args as [string, boolean?]));

  it("authorityKeyIdentifier needs the issuer's key identifier only for keyid:always", () => {
    const factory = new OpenSSL.X509.ExtensionFactory();
    factory.issuerCertificate = new OpenSSL.X509.Certificate();
    expect(Buffer.from(aki(factory, "keyid").toDer()).toString("hex")).toBe(
      "30090603551d2304023000",
    );
    expect(() => aki(factory, "keyid:always", true)).toThrow(
      new OpenSSL.X509.ExtensionError(
        "authorityKeyIdentifier = critical,keyid:always: error in extension (name=authorityKeyIdentifier, value=keyid:always)",
      ),
    );
  });

  it("authorityKeyIdentifier keyid leaves out the identifier of a certificate that is its own issuer", () => {
    const factory = new OpenSSL.X509.ExtensionFactory();
    const cert = new OpenSSL.X509.Certificate();
    cert.publicKey = new OpenSSL.PKey.RSA(2048).publicKey;
    factory.subjectCertificate = factory.issuerCertificate = cert;
    cert.addExtension(factory.createExtension("subjectKeyIdentifier", "hash"));
    expect(Buffer.from(aki(factory, "keyid").toDer()).toString("hex")).toBe(
      "30090603551d2304023000",
    );
    expect(aki(factory, "keyid:always").toDer()).toHaveLength(33);
    for (const subject of [null, new OpenSSL.X509.Certificate()]) {
      factory.subjectCertificate = subject;
      expect(aki(factory, "keyid").toDer()).toHaveLength(33);
    }
  });

  it("authorityKeyIdentifier raises without an issuer certificate", () => {
    expect(() => aki(new OpenSSL.X509.ExtensionFactory(), "keyid")).toThrow(
      new OpenSSL.X509.ExtensionError(
        "authorityKeyIdentifier = keyid: error in extension (name=authorityKeyIdentifier, value=keyid)",
      ),
    );
  });
});

describe("OpenSSL::SSL::SSLSocket", () => {
  function signedDer(cn: string, san: string | null): Uint8Array {
    const key = new OpenSSL.PKey.RSA(2048);
    const cert = new OpenSSL.X509.Certificate();
    cert.version = 2;
    cert.serial = 1;
    cert.subject = cert.issuer = OpenSSL.X509.Name.parse(`/CN=${cn}`);
    cert.publicKey = key.publicKey;
    cert.notBefore = new Date(Date.now() - 3600 * 1000);
    cert.notAfter = new Date(Date.now() + 3600 * 1000);
    if (san !== null) {
      cert.addExtension(new OpenSSL.X509.ExtensionFactory().createExtension("subjectAltName", san));
    }
    cert.sign(key, OpenSSL.Digest.SHA256);
    return cert.toDer();
  }

  function fakeIo(der: Uint8Array | null, seen: { session?: Uint8Array | null } = {}) {
    return {
      cipher: ["TLS_AES_128_GCM_SHA256", "TLSv1.3", 128, 128],
      close() {},
      async startSsl(options: import("../lib/http-adapter.js").HttpSslOptions) {
        seen.session = options.session;
        options.sessionNewCb!(Uint8Array.of(1, 2, 3));
        options.peerCertCb!(der);
      },
    } as never;
  }

  function verifyNone() {
    const context = new OpenSSL.SSL.SSLContext();
    context.setParams({ verifyMode: OpenSSL.SSL.VERIFY_NONE });
    return context;
  }

  it("post_connection_check matches a subjectAltName dNSName, wildcard and iPAddress", async () => {
    const der = signedDer("ignored", "DNS:*.example.com,IP:10.0.0.1");
    const ssl = new OpenSSL.SSL.SSLSocket(fakeIo(der), verifyNone());
    await ssl.connect();
    expect(ssl.postConnectionCheck("www.example.com")).toBe(true);
    expect(ssl.postConnectionCheck("10.0.0.1")).toBe(true);
    expect(() => ssl.postConnectionCheck("ignored")).toThrow(
      'hostname "ignored" does not match the server certificate',
    );
    expect(() => ssl.postConnectionCheck("a.b.example.com")).toThrow(OpenSSL.SSL.SSLError);
  });

  it("post_connection_check falls back to the subject CN and raises without a peer cert", async () => {
    const ssl = new OpenSSL.SSL.SSLSocket(fakeIo(signedDer("Host.Example", null)), verifyNone());
    await ssl.connect();
    expect(ssl.postConnectionCheck("host.example")).toBe(true);

    const none = new OpenSSL.SSL.SSLSocket(fakeIo(null), verifyNone());
    await none.connect();
    expect(() => none.postConnectionCheck("host.example")).toThrow(
      "Peer verification enabled, but no certificate received.",
    );
  });

  it("session= resumes the session the context's session_new_cb received", async () => {
    const context = verifyNone();
    let cached: InstanceType<typeof OpenSSL.SSL.Session> | null = null;
    context.sessionNewCb = (_sock, sess) => (cached = sess);
    await new OpenSSL.SSL.SSLSocket(fakeIo(null), context).connect();
    expect(cached!._der).toEqual(Uint8Array.of(1, 2, 3));

    const seen: { session?: Uint8Array | null } = {};
    const ssl = new OpenSSL.SSL.SSLSocket(fakeIo(null, seen), context);
    ssl.session = cached!;
    await ssl.connect();
    expect(seen.session).toEqual(Uint8Array.of(1, 2, 3));
  });

  it("verify_hostname and verify_wildcard follow RFC 6125", () => {
    const { verifyHostname, verifyWildcard } = OpenSSL.SSL;
    expect(verifyHostname("www.example.com", "*.example.com")).toBe(true);
    expect(verifyHostname("example.com", "*.example.com")).toBe(false);
    expect(verifyHostname("foo.example.com.", "*.example.com")).toBe(true);
    expect(verifyHostname("foo.example.com", "f*.example.com")).toBe(true);
    expect(verifyHostname("xn--abc.example.com", "x*.example.com")).toBe(false);
    expect(verifyWildcard("foo", "*")).toBe(true);
    expect(verifyWildcard("foo", "f*o*")).toBe(false);
  });
});
