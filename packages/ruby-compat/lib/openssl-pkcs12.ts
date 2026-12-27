import { getCrypto } from "./crypto-adapter.js";
import { ASN1, ASN1Data, _decodeAt } from "./openssl-asn1.js";
import { BN } from "./openssl-bn.js";
import { OpenSSLError } from "./openssl-error.js";

/**
 * `OpenSSL::PKCS12::PKCS12Error` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:263`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class PKCS12Error extends OpenSSLError {}

interface Pbe {
  id: string;
  cipher: string;
  keyLength: number;
  ivLength: number;
}

interface PbeName extends Pbe {
  names: string[];
}

const DATA = "1.2.840.113549.1.7.1";
const ENCRYPTED_DATA = "1.2.840.113549.1.7.6";
const PBES2 = "1.2.840.113549.1.5.13";
const PBKDF2 = "1.2.840.113549.1.5.12";
const KEY_BAG = "1.2.840.113549.1.12.10.1.1";
const SHROUDED_KEY_BAG = "1.2.840.113549.1.12.10.1.2";
const CERT_BAG = "1.2.840.113549.1.12.10.1.3";
const SAFE_CONTENTS_BAG = "1.2.840.113549.1.12.10.1.6";
const X509_CERTIFICATE = "1.2.840.113549.1.9.22.1";
const FRIENDLY_NAME = "1.2.840.113549.1.9.20";
const LOCAL_KEY_ID = "1.2.840.113549.1.9.21";
const KEY_USAGE = "2.5.29.15";
const SHA256 = "2.16.840.1.101.3.4.2.1";
const HMAC_WITH_SHA256 = "1.2.840.113549.2.9";

const SALT_LENGTH = 16;
const DEFAULT_ITER = 2048;

const KEY_ID = 1;
const IV_ID = 2;
const MAC_ID = 3;

const PKCS12_PBES: PbeName[] = [
  {
    names: ["PBE-SHA1-RC4-128", "pbeWithSHA1And128BitRC4"],
    id: "1.2.840.113549.1.12.1.1",
    cipher: "rc4",
    keyLength: 16,
    ivLength: 0,
  },
  {
    names: ["PBE-SHA1-RC4-40", "pbeWithSHA1And40BitRC4"],
    id: "1.2.840.113549.1.12.1.2",
    cipher: "rc4-40",
    keyLength: 5,
    ivLength: 0,
  },
  {
    names: ["PBE-SHA1-3DES", "pbeWithSHA1And3-KeyTripleDES-CBC"],
    id: "1.2.840.113549.1.12.1.3",
    cipher: "des-ede3-cbc",
    keyLength: 24,
    ivLength: 8,
  },
  {
    names: ["PBE-SHA1-2DES", "pbeWithSHA1And2-KeyTripleDES-CBC"],
    id: "1.2.840.113549.1.12.1.4",
    cipher: "des-ede-cbc",
    keyLength: 16,
    ivLength: 8,
  },
  {
    names: ["PBE-SHA1-RC2-128", "pbeWithSHA1And128BitRC2-CBC"],
    id: "1.2.840.113549.1.12.1.5",
    cipher: "rc2-cbc",
    keyLength: 16,
    ivLength: 8,
  },
  {
    names: ["PBE-SHA1-RC2-40", "pbeWithSHA1And40BitRC2-CBC"],
    id: "1.2.840.113549.1.12.1.6",
    cipher: "rc2-40-cbc",
    keyLength: 5,
    ivLength: 8,
  },
];

const PBES2_CIPHERS: PbeName[] = [
  {
    names: ["DES-EDE3-CBC", "des-ede3-cbc"],
    id: "1.2.840.113549.3.7",
    cipher: "des-ede3-cbc",
    keyLength: 24,
    ivLength: 8,
  },
  {
    names: ["AES-128-CBC", "aes-128-cbc"],
    id: "2.16.840.1.101.3.4.1.2",
    cipher: "aes-128-cbc",
    keyLength: 16,
    ivLength: 16,
  },
  {
    names: ["AES-192-CBC", "aes-192-cbc"],
    id: "2.16.840.1.101.3.4.1.22",
    cipher: "aes-192-cbc",
    keyLength: 24,
    ivLength: 16,
  },
  {
    names: ["AES-256-CBC", "aes-256-cbc"],
    id: "2.16.840.1.101.3.4.1.42",
    cipher: "aes-256-cbc",
    keyLength: 32,
    ivLength: 16,
  },
];

const DIGESTS: Record<string, string> = {
  "1.2.840.113549.2.5": "md5",
  "1.3.14.3.2.26": "sha1",
  "2.16.840.1.101.3.4.2.4": "sha224",
  [SHA256]: "sha256",
  "2.16.840.1.101.3.4.2.2": "sha384",
  "2.16.840.1.101.3.4.2.3": "sha512",
};

const PRFS: Record<string, string> = {
  "1.2.840.113549.2.7": "sha1",
  "1.2.840.113549.2.8": "sha224",
  [HMAC_WITH_SHA256]: "sha256",
  "1.2.840.113549.2.10": "sha384",
  "1.2.840.113549.2.11": "sha512",
};

function _random(length: number): Uint8Array {
  return new Uint8Array(getCrypto().randomBytes(length));
}

function _hash(name: string, ...data: Uint8Array[]): Uint8Array {
  const hash = getCrypto().createHash(name);
  for (const part of data) hash.update(part);
  return new Uint8Array(hash.digest());
}

function _items(node: ASN1Data | undefined): ASN1Data[] {
  if (!(node instanceof ASN1.Sequence)) throw new PKCS12Error("parse error");
  return node.value as ASN1Data[];
}

function _oid(node: ASN1Data | undefined): string {
  if (!(node instanceof ASN1.ObjectId)) throw new PKCS12Error("parse error");
  return node.oid();
}

function _integer(node: ASN1Data | undefined): number {
  if (!(node instanceof ASN1.Integer)) throw new PKCS12Error("parse error");
  return Number((node.value as BN).toI());
}

function _octets(node: ASN1Data | undefined): Uint8Array {
  if (Array.isArray(node?.value)) {
    const parts = (node.value as ASN1Data[]).map(_octets);
    const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
  if (!(node?.value instanceof Uint8Array)) throw new PKCS12Error("parse error");
  return node.value;
}

function _octetString(node: ASN1Data | undefined): Uint8Array {
  if (node?.tagClass !== "UNIVERSAL" || node.tag !== ASN1.OctetString.UNIVERSAL_TAG)
    throw new PKCS12Error("parse error");
  return _octets(node);
}

function _explicit(node: ASN1Data | undefined): ASN1Data {
  if (node?.tagClass !== "CONTEXT_SPECIFIC" || node.tag !== 0 || !Array.isArray(node.value))
    throw new PKCS12Error("parse error");
  return (node.value as ASN1Data[])[0];
}

function _bmp(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    out[i * 2] = str.charCodeAt(i) >> 8;
    out[i * 2 + 1] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function _keyGen(
  pass: string | null,
  salt: Uint8Array,
  id: number,
  iter: number,
  n: number,
  digest: string,
): Uint8Array {
  const v = digest === "sha384" || digest === "sha512" ? 128 : 64;
  const fill = (bytes: Uint8Array): number[] =>
    Array.from(
      { length: v * Math.ceil(bytes.length / v) },
      (_, index) => bytes[index % bytes.length],
    );
  const D = new Uint8Array(v).fill(id);
  const I = Uint8Array.from([
    ...fill(salt),
    ...fill(pass === null ? new Uint8Array(0) : _bmp(`${pass}\0`)),
  ]);
  const out = new Uint8Array(n);
  for (let at = 0; ;) {
    let A = _hash(digest, D, I);
    for (let j = 1; j < iter; j++) A = _hash(digest, A);
    out.set(A.subarray(0, n - at), at);
    at += A.length;
    if (at >= n) return out;
    for (let block = 0; block < I.length; block += v) {
      let carry = 1;
      for (let k = v - 1; k >= 0; k--) {
        carry += I[block + k] + A[k % A.length];
        I[block + k] = carry & 0xff;
        carry >>= 8;
      }
    }
  }
}

function _pbeKey(
  algorithm: ASN1Data | undefined,
  pass: string | null,
): { cipher: string; key: Uint8Array; iv: Uint8Array } {
  const [id, params] = _items(algorithm);
  const oid = _oid(id);
  if (oid === PBES2) return _pbes2Key(params, pass);
  const pbe = PKCS12_PBES.find((entry) => entry.id === oid);
  if (pbe === undefined) throw new PKCS12Error("unsupported");
  const [salt, iter] = _items(params);
  const derive = (use: number, length: number) =>
    _keyGen(pass, _octetString(salt), use, _integer(iter), length, "sha1");
  return {
    cipher: pbe.cipher,
    key: derive(KEY_ID, pbe.keyLength),
    iv: derive(IV_ID, pbe.ivLength),
  };
}

function _pbes2Key(
  params: ASN1Data | undefined,
  pass: string | null,
): { cipher: string; key: Uint8Array; iv: Uint8Array } {
  const [kdf, scheme] = _items(params).map(_items);
  const encryption = _oid(scheme[0]);
  const pbe = PBES2_CIPHERS.find((entry) => entry.id === encryption);
  if (pbe === undefined || _oid(kdf[0]) !== PBKDF2) throw new PKCS12Error("unsupported");
  const [salt, iter, ...rest] = _items(kdf[1]);
  if (rest[0] instanceof ASN1.Integer && _integer(rest.shift()) !== pbe.keyLength)
    throw new PKCS12Error("unsupported");
  const prf = rest.length === 0 ? "sha1" : PRFS[_oid(_items(rest[0])[0])];
  if (prf === undefined) throw new PKCS12Error("unsupported");
  return {
    cipher: pbe.cipher,
    key: getCrypto().pbkdf2Sync(
      new TextEncoder().encode(pass ?? ""),
      _octetString(salt),
      _integer(iter),
      pbe.keyLength,
      prf,
    ),
    iv: _octetString(scheme[1]),
  };
}

function _decrypt(
  algorithm: ASN1Data | undefined,
  data: Uint8Array,
  pass: string | null,
): Uint8Array {
  const { cipher, key, iv } = _pbeKey(algorithm, pass);
  let decipher;
  try {
    decipher = getCrypto().createDecipheriv(cipher, key, iv);
  } catch {
    throw new PKCS12Error("unsupported");
  }
  try {
    return Uint8Array.from([...decipher.update(data), ...decipher.final()]);
  } catch {
    throw new PKCS12Error("parse error");
  }
}

function _pbeAlgorithm(pbe: Pbe, iter: number): ASN1Data {
  const salt = new ASN1.OctetString(_random(SALT_LENGTH));
  if (PKCS12_PBES.some((entry) => entry.id === pbe.id)) {
    return new ASN1.Sequence([
      new ASN1.ObjectId(pbe.id),
      new ASN1.Sequence([salt, new ASN1.Integer(iter)]),
    ]);
  }
  return new ASN1.Sequence([
    new ASN1.ObjectId(PBES2),
    new ASN1.Sequence([
      new ASN1.Sequence([
        new ASN1.ObjectId(PBKDF2),
        new ASN1.Sequence([
          salt,
          new ASN1.Integer(iter),
          new ASN1.Sequence([new ASN1.ObjectId(HMAC_WITH_SHA256), new ASN1.Null(null)]),
        ]),
      ]),
      new ASN1.Sequence([new ASN1.ObjectId(pbe.id), new ASN1.OctetString(_random(pbe.ivLength))]),
    ]),
  ]);
}

function _encrypt(algorithm: ASN1Data, data: Uint8Array, pass: string | null): Uint8Array {
  const { cipher, key, iv } = _pbeKey(ASN1.decode(algorithm.toDer()), pass);
  try {
    const impl = getCrypto().createCipheriv(cipher, key, iv);
    return Uint8Array.from([...impl.update(data), ...impl.final()]);
  } catch {
    throw new PKCS12Error("encrypt error");
  }
}

function _mac(
  content: Uint8Array,
  pass: string | null,
  salt: Uint8Array,
  iter: number,
  digest: string,
): Uint8Array {
  const key = _keyGen(pass, salt, MAC_ID, iter, _hash(digest).length, digest);
  return new Uint8Array(getCrypto().createHmac(digest, key).update(content).digest());
}

function _verifyMac(macData: ASN1Data, content: Uint8Array, pass: string | null): boolean {
  const [info, salt, iter] = _items(macData);
  const [algorithm, digest] = _items(info);
  const name = DIGESTS[_oid(_items(algorithm)[0])];
  if (name === undefined) return false;
  const expected = _octetString(digest);
  const actual = _mac(
    content,
    pass,
    _octetString(salt),
    iter === undefined ? 1 : _integer(iter),
    name,
  );
  return expected.length === actual.length && getCrypto().timingSafeEqual(expected, actual);
}

interface Contents {
  key: Uint8Array | null;
  certs: Uint8Array[];
}

function _parseBags(safeContents: ASN1Data, pass: string | null, out: Contents): void {
  for (const bag of _items(safeContents)) {
    const [id, value] = _items(bag);
    switch (_oid(id)) {
      case KEY_BAG:
        out.key ??= _explicit(value).toDer();
        break;
      case SHROUDED_KEY_BAG: {
        if (out.key !== null) break;
        const [algorithm, data] = _items(_explicit(value));
        out.key = _decrypt(algorithm, _octetString(data), pass);
        break;
      }
      case CERT_BAG: {
        const [type, cert] = _items(_explicit(value));
        if (_oid(type) === X509_CERTIFICATE) out.certs.push(_octetString(_explicit(cert)));
        break;
      }
      case SAFE_CONTENTS_BAG:
        _parseBags(_explicit(value), pass, out);
        break;
    }
  }
}

/**
 * `d2i_PKCS12_bio` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:189`): the first object in
 * `der`, once it is known to be a PFX.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _d2iPkcs12(der: Uint8Array): Uint8Array {
  if (!_isWhole(der)) throw new PKCS12Error("parse error");
  try {
    const [pfx, end] = _decodeAt(der, 0);
    const [version, authSafe, macData] = _items(pfx);
    _integer(version);
    const [type, content] = _items(authSafe);
    _oid(type);
    _explicit(content);
    if (macData !== undefined) {
      const [info, salt, iter] = _items(macData);
      const [algorithm, digest] = _items(info);
      _oid(_items(algorithm)[0]);
      _octetString(digest);
      _octetString(salt);
      if (iter !== undefined) _integer(iter);
    }
    return der.slice(0, end);
  } catch {
    throw new PKCS12Error("invalid null pkcs12 pointer");
  }
}

function _isWhole(der: Uint8Array): boolean {
  const [, first] = der;
  if (first === undefined) return false;
  if (first <= 0x80) return first === 0x80 || der.length >= first + 2;
  const length = der.subarray(2, 2 + (first & 0x7f)).reduce((n, byte) => n * 256 + byte, 0);
  return der.length >= 2 + (first & 0x7f) + length;
}

/**
 * `PKCS12_parse` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:197`): the PKCS #8 key and
 * the certificates of a PFX, read after its MAC is verified.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _pkcs12Parse(der: Uint8Array, pass: string | null): Contents {
  const [, authSafe, macData] = _items(ASN1.decode(der));
  const [type, wrapped] = _items(authSafe);
  if (_oid(type) !== DATA)
    throw new PKCS12Error(macData === undefined ? "parse error" : "mac verify failure");
  const content = _octetString(_explicit(wrapped));
  if (macData !== undefined) {
    const candidates = pass === null || pass === "" ? [null, ""] : [pass];
    const verified = candidates.find((candidate) => _verifyMac(macData, content, candidate));
    if (verified === undefined) throw new PKCS12Error("mac verify failure");
    pass = verified;
  } else if (pass === "") {
    pass = null;
  }
  const out: Contents = { key: null, certs: [] };
  for (const info of _items(ASN1.decode(content))) {
    const [id, body] = _items(info);
    switch (_oid(id)) {
      case DATA:
        _parseBags(ASN1.decode(_octetString(_explicit(body))), pass, out);
        break;
      case ENCRYPTED_DATA: {
        const [, encrypted] = _items(_explicit(body));
        const [, algorithm, data] = _items(encrypted);
        _parseBags(ASN1.decode(_decrypt(algorithm, _octets(data), pass)), pass, out);
        break;
      }
    }
  }
  return out;
}

/**
 * `OBJ_txt2nid` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:114`), for the password-based
 * encryption algorithms: the PKCS #12 ones, and a cipher name for PBES2.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _pbeFor(name: string | null): Pbe | undefined {
  return [...PKCS12_PBES, ...PBES2_CIPHERS].find(
    (pbe) => pbe.names.includes(name ?? "AES-256-CBC") || pbe.id === name,
  );
}

function _attribute(oid: string, value: ASN1Data): ASN1Data {
  return new ASN1.Sequence([new ASN1.ObjectId(oid), new ASN1.Set([value])]);
}

function _safeBag(oid: string, value: ASN1Data, attributes: ASN1Data[]): ASN1Data {
  const items: ASN1Data[] = [new ASN1.ObjectId(oid), new ASN1Data([value], 0, "CONTEXT_SPECIFIC")];
  if (attributes.length > 0) items.push(new ASN1.Set(attributes));
  return new ASN1.Sequence(items);
}

function _contentInfo(oid: string, content: ASN1Data): ASN1Data {
  return new ASN1.Sequence([
    new ASN1.ObjectId(oid),
    new ASN1Data([content], 0, "CONTEXT_SPECIFIC"),
  ]);
}

function _certBag(cert: Uint8Array, attributes: ASN1Data[]): ASN1Data {
  const value = new ASN1.Sequence([
    new ASN1.ObjectId(X509_CERTIFICATE),
    new ASN1Data([new ASN1.OctetString(cert)], 0, "CONTEXT_SPECIFIC"),
  ]);
  return _safeBag(CERT_BAG, value, attributes);
}

function _keyUsage(pkcs8: Uint8Array, keytype: number): Uint8Array {
  const bits = new ASN1.BitString(Uint8Array.of(keytype));
  while (bits.unusedBits < 7 && !(keytype & (1 << bits.unusedBits))) bits.unusedBits++;
  return new ASN1.Sequence([
    ..._items(ASN1.decode(pkcs8)),
    new ASN1Data([_attribute(KEY_USAGE, bits)], 0, "CONTEXT_SPECIFIC"),
  ]).toDer();
}

/**
 * `PKCS12_create` (`vendor/ruby/v3.3.11/ext/openssl/ossl_pkcs12.c:139`) over DER: a PKCS #8 key,
 * its certificate, and the certificates that go with it.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _pkcs12Create(
  pass: string | null,
  name: string | null,
  pkcs8: Uint8Array,
  cert: Uint8Array,
  ca: Uint8Array[],
  keyPbe: Pbe,
  certPbe: Pbe,
  keyIter: number,
  macIter: number,
  keytype: number,
): Uint8Array {
  if (name !== null && /[\ud800-\udfff]/.test(name)) throw new PKCS12Error("ASN1 lib");
  const attributes: ASN1Data[] = [];
  if (name !== null) {
    const bmpString = new ASN1.Primitive(_bmp(name), 30, null, "UNIVERSAL");
    attributes.push(_attribute(FRIENDLY_NAME, bmpString));
  }
  attributes.push(_attribute(LOCAL_KEY_ID, new ASN1.OctetString(_hash("sha1", cert))));
  attributes.sort((a, b) => a.toDer().length - b.toDer().length);

  const certBags = new ASN1.Sequence([
    _certBag(cert, attributes),
    ...ca.map((der) => _certBag(der, [])),
  ]);
  const certAlgorithm = _pbeAlgorithm(certPbe, keyIter || DEFAULT_ITER);
  const encryptedCerts = new ASN1.Sequence([
    new ASN1.Integer(0),
    new ASN1.Sequence([
      new ASN1.ObjectId(DATA),
      certAlgorithm,
      new ASN1Data(_encrypt(certAlgorithm, certBags.toDer(), pass), 0, "CONTEXT_SPECIFIC"),
    ]),
  ]);

  const keyAlgorithm = _pbeAlgorithm(keyPbe, keyIter || DEFAULT_ITER);
  const key = keytype === 0 ? pkcs8 : _keyUsage(pkcs8, keytype);
  const keyBag = _safeBag(
    SHROUDED_KEY_BAG,
    new ASN1.Sequence([keyAlgorithm, new ASN1.OctetString(_encrypt(keyAlgorithm, key, pass))]),
    attributes,
  );

  const content = new ASN1.Sequence([
    _contentInfo(ENCRYPTED_DATA, encryptedCerts),
    _contentInfo(DATA, new ASN1.OctetString(new ASN1.Sequence([keyBag]).toDer())),
  ]).toDer();

  const pfx: ASN1Data[] = [new ASN1.Integer(3), _contentInfo(DATA, new ASN1.OctetString(content))];
  if (macIter !== -1) {
    const salt = _random(SALT_LENGTH);
    const iter = macIter || DEFAULT_ITER;
    pfx.push(
      new ASN1.Sequence([
        new ASN1.Sequence([
          new ASN1.Sequence([new ASN1.ObjectId(SHA256), new ASN1.Null(null)]),
          new ASN1.OctetString(_mac(content, pass, salt, iter, "sha256")),
        ]),
        new ASN1.OctetString(salt),
        new ASN1.Integer(iter),
      ]),
    );
  }
  return new ASN1.Sequence(pfx).toDer();
}
