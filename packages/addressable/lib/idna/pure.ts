/* eslint-disable no-misleading-character-class, no-control-regex */
import { Addressable } from "../namespaces.js";
import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { UnicodeNormalization } from "../unicode-normalization.js";

const ACE_PREFIX = "xn--";
const UTF8_REGEX = /^[\t\n\r\x20-\x7E\u0080-\uD7FF\uE000-\u{10FFFF}]*$/u;
const UTF8_REGEX_MULTIBYTE = /[\u0080-\uD7FF\uE000-\u{10FFFF}]/u;
const NAMEPREP_PROHIBITED = new RegExp(
  "[" +
    [
      "\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000",
      "\u0080-\u009F\u06DD\u070F\u180E\u200C\u200D\u2028\u2029" +
        "\u2060-\u2063\u206A-\u206F\uFEFF\uFFF9-\uFFFC\u{1D173}-\u{1D17A}",
      "\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}",
      "\uFDD0-\uFDEF" +
        Array.from({ length: 17 }, (_, plane) =>
          pack([plane * 0x10000 + 0xfffe, 0x2d, plane * 0x10000 + 0xffff], "U*"),
        ).join(""),
      "\uFFFD",
      "\u2FF0-\u2FFB",
      "\u0340\u0341\u200E\u200F\u202A-\u202E",
      "\u{E0001}\u{E0020}-\u{E007F}",
      "\u00AD\u034F\u1806\u180B-\u180D\uFE00-\uFE0F",
    ].join("") +
    "]",
  "u",
);
const DISPLAY_CHANGING = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const LABEL_SEPARATORS = /[.\u3002\uFF0E\uFF61]/;
// prettier-ignore
const RAND_AL_CAT = /[\u05BE\u05C0\u05C3\u05D0-\u05EA\u05F0-\u05F4\u061B\u061F\u0621-\u063A\u0640-\u064A\u066D-\u066F\u0671-\u06D5\u06DD\u06E5\u06E6\u06FA-\u06FE\u0700-\u070D\u0710\u0712-\u072C\u0780-\u07A5\u07B1\u200F\uFB1D\uFB1F-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C\uFB3E\uFB40\uFB41\uFB43\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFC\uFE70-\uFE74\uFE76-\uFEFC]/u;
// prettier-ignore
const L_CAT = /[A-Za-z\u00AA\u00B5\u00BA\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u0220\u0222-\u0233\u0250-\u02AD\u02B0-\u02B8\u02BB-\u02C1\u02D0\u02D1\u02E0-\u02E4\u02EE\u037A\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03CE\u03D0-\u03F5\u0400-\u0482\u048A-\u04CE\u04D0-\u04F5\u04F8\u04F9\u0500-\u050F\u0531-\u0556\u0559-\u055F\u0561-\u0587\u0589\u0903\u0905-\u0939\u093D-\u0940\u0949-\u094C\u0950\u0958-\u0961\u0964-\u0970\u0982\u0983\u0985-\u098C\u098F\u0990\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BE-\u09C0\u09C7\u09C8\u09CB\u09CC\u09D7\u09DC\u09DD\u09DF-\u09E1\u09E6-\u09F1\u09F4-\u09FA\u0A05-\u0A0A\u0A0F\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32\u0A33\u0A35\u0A36\u0A38\u0A39\u0A3E-\u0A40\u0A59-\u0A5C\u0A5E\u0A66-\u0A6F\u0A72-\u0A74\u0A83\u0A85-\u0A8B\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2\u0AB3\u0AB5-\u0AB9\u0ABD-\u0AC0\u0AC9\u0ACB\u0ACC\u0AD0\u0AE0\u0AE6-\u0AEF\u0B02\u0B03\u0B05-\u0B0C\u0B0F\u0B10\u0B13-\u0B28\u0B2A-\u0B30\u0B32\u0B33\u0B36-\u0B39\u0B3D\u0B3E\u0B40\u0B47\u0B48\u0B4B\u0B4C\u0B57\u0B5C\u0B5D\u0B5F-\u0B61\u0B66-\u0B70\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99\u0B9A\u0B9C\u0B9E\u0B9F\u0BA3\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB5\u0BB7-\u0BB9\u0BBE\u0BBF\u0BC1\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCC\u0BD7\u0BE7-\u0BF2\u0C01-\u0C03\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C33\u0C35-\u0C39\u0C41-\u0C44\u0C60\u0C61\u0C66-\u0C6F\u0C82\u0C83\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9\u0CBE\u0CC0-\u0CC4\u0CC7\u0CC8\u0CCA\u0CCB\u0CD5\u0CD6\u0CDE\u0CE0\u0CE1\u0CE6-\u0CEF\u0D02\u0D03\u0D05-\u0D0C\u0D0E-\u0D10\u0D12-\u0D28\u0D2A-\u0D39\u0D3E-\u0D40\u0D46-\u0D48\u0D4A-\u0D4C\u0D57\u0D60\u0D61\u0D66-\u0D6F\u0D82\u0D83\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0DCF-\u0DD1\u0DD8-\u0DDF\u0DF2-\u0DF4\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E4F-\u0E5B\u0E81\u0E82\u0E84\u0E87\u0E88\u0E8A\u0E8D\u0E94-\u0E97\u0E99-\u0E9F\u0EA1-\u0EA3\u0EA5\u0EA7\u0EAA\u0EAB\u0EAD-\u0EB0\u0EB2\u0EB3\u0EBD\u0EC0-\u0EC4\u0EC6\u0ED0-\u0ED9\u0EDC\u0EDD\u0F00-\u0F17\u0F1A-\u0F34\u0F36\u0F38\u0F3E-\u0F47\u0F49-\u0F6A\u0F7F\u0F85\u0F88-\u0F8B\u0FBE-\u0FC5\u0FC7-\u0FCC\u0FCF\u1000-\u1021\u1023-\u1027\u1029\u102A\u102C\u1031\u1038\u1040-\u1057\u10A0-\u10C5\u10D0-\u10F8\u10FB\u1100-\u1159\u115F-\u11A2\u11A8-\u11F9\u1200-\u1206\u1208-\u1246\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1286\u1288\u128A-\u128D\u1290-\u12AE\u12B0\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12CE\u12D0-\u12D6\u12D8-\u12EE\u12F0-\u130E\u1310\u1312-\u1315\u1318-\u131E\u1320-\u1346\u1348-\u135A\u1361-\u137C\u13A0-\u13F4\u1401-\u1676\u1681-\u169A\u16A0-\u16F0\u1700-\u170C\u170E-\u1711\u1720-\u1731\u1735\u1736\u1740-\u1751\u1760-\u176C\u176E-\u1770\u1780-\u17B6\u17BE-\u17C5\u17C7\u17C8\u17D4-\u17DA\u17DC\u17E0-\u17E9\u1810-\u1819\u1820-\u1877\u1880-\u18A8\u1E00-\u1E9B\u1EA0-\u1EF9\u1F00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u200E\u2071\u207F\u2102\u2107\u210A-\u2113\u2115\u2119-\u211D\u2124\u2126\u2128\u212A-\u212D\u212F-\u2131\u2133-\u2139\u213D-\u213F\u2145-\u2149\u2160-\u2183\u2336-\u237A\u2395\u249C-\u24E9\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303C\u3041-\u3096\u309D-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312C\u3131-\u318E\u3190-\u31B7\u31F0-\u321C\u3220-\u3243\u3260-\u327B\u327F-\u32B0\u32C0-\u32CB\u32D0-\u32FE\u3300-\u3376\u337B-\u33DD\u33E0-\u33FE\u3400-\u4DB5\u4E00-\u9FA5\uA000-\uA48C\uAC00-\uD7A3\uE000-\uFA2D\uFA30-\uFA6A\uFB00-\uFB06\uFB13-\uFB17\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC\u{10300}-\u{1031E}\u{10320}-\u{10323}\u{10330}-\u{1034A}\u{10400}-\u{10425}\u{10428}-\u{1044D}\u{1D000}-\u{1D0F5}\u{1D100}-\u{1D126}\u{1D12A}-\u{1D166}\u{1D16A}-\u{1D172}\u{1D183}\u{1D184}\u{1D18C}-\u{1D1A9}\u{1D1AE}-\u{1D1DD}\u{1D400}-\u{1D454}\u{1D456}-\u{1D49C}\u{1D49E}\u{1D49F}\u{1D4A2}\u{1D4A5}\u{1D4A6}\u{1D4A9}-\u{1D4AC}\u{1D4AE}-\u{1D4B9}\u{1D4BB}\u{1D4BD}-\u{1D4C0}\u{1D4C2}\u{1D4C3}\u{1D4C5}-\u{1D505}\u{1D507}-\u{1D50A}\u{1D50D}-\u{1D514}\u{1D516}-\u{1D51C}\u{1D51E}-\u{1D539}\u{1D53B}-\u{1D53E}\u{1D540}-\u{1D544}\u{1D546}\u{1D54A}-\u{1D550}\u{1D552}-\u{1D6A3}\u{1D6A8}-\u{1D7C9}\u{20000}-\u{2A6D6}\u{2F800}-\u{2FA1D}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u;
const MAPPED_TO_NOTHING =
  /[\u00AD\u034F\u1806\u180B-\u180D\u200B-\u200D\u2060\uFE00-\uFE0F\uFEFF]/gu;

const NOT_STD3 = /[\x00-\x2C\x2E\x2F\x3A-\x40\x5B-\x60\x7B-\x7F]|^-|-$/;

export class InvalidLabel extends StandardError {}

const UNICODE_DATA_LOWERCASE = 5;
const UNICODE_DATA: Record<number, { [UNICODE_DATA_LOWERCASE]: number | null }> = {};
for (const run of "65,90,1,32 192,214,1,32 216,222,1,32 256,302,2,1 304,304,1,-199 306,310,2,1 313,327,2,1 330,374,2,1 376,376,1,-121 377,381,2,1 385,385,1,210 386,388,2,1 390,390,1,206 391,391,1,1 393,394,1,205 395,395,1,1 398,398,1,79 399,399,1,202 400,400,1,203 401,401,1,1 403,403,1,205 404,404,1,207 406,406,1,211 407,407,1,209 408,408,1,1 412,412,1,211 413,413,1,213 415,415,1,214 416,420,2,1 422,422,1,218 423,423,1,1 425,425,1,218 428,428,1,1 430,430,1,218 431,431,1,1 433,434,1,217 435,437,2,1 439,439,1,219 440,440,1,1 444,444,1,1 452,452,1,2 453,453,1,1 455,455,1,2 456,456,1,1 458,458,1,2 459,475,2,1 478,494,2,1 497,497,1,2 498,500,2,1 502,502,1,-97 503,503,1,-56 504,542,2,1 546,562,2,1 902,902,1,38 904,906,1,37 908,908,1,64 910,911,1,63 913,929,1,32 931,939,1,32 986,1006,2,1 1024,1039,1,80 1040,1071,1,32 1120,1152,2,1 1164,1214,2,1 1217,1219,2,1 1223,1223,1,1 1227,1227,1,1 1232,1268,2,1 1272,1272,1,1 1329,1366,1,48 7680,7828,2,1 7840,7928,2,1 7944,7951,1,-8 7960,7965,1,-8 7976,7983,1,-8 7992,7999,1,-8 8008,8013,1,-8 8025,8031,2,-8 8040,8047,1,-8 8072,8079,1,-8 8088,8095,1,-8 8104,8111,1,-8 8120,8121,1,-8 8122,8123,1,-74 8124,8124,1,-9 8136,8139,1,-86 8140,8140,1,-9 8152,8153,1,-8 8154,8155,1,-100 8168,8169,1,-8 8170,8171,1,-112 8172,8172,1,-7 8184,8185,1,-128 8186,8187,1,-126 8188,8188,1,-9 8486,8486,1,-7517 8490,8490,1,-8383 8491,8491,1,-8262 8544,8559,1,16 9398,9423,1,26 65313,65338,1,32".split(
  " ",
)) {
  const [first, last, step, offset] = run.split(",").map(Number);
  for (let codepoint = first; codepoint <= last; codepoint += step) {
    UNICODE_DATA[codepoint] = { [UNICODE_DATA_LOWERCASE]: codepoint + offset };
  }
}

const UNICODE_MAX_LENGTH = 256;
const ACE_MAX_LENGTH = 256;
const PUNYCODE_BASE = 36;
const PUNYCODE_TMIN = 1;
const PUNYCODE_TMAX = 26;
const PUNYCODE_SKEW = 38;
const PUNYCODE_DAMP = 700;
const PUNYCODE_INITIAL_BIAS = 72;
const PUNYCODE_INITIAL_N = 0x80;
const PUNYCODE_DELIMITER = 0x2d;
const PUNYCODE_MAXINT = 2 ** 64;

class PunycodeBadInput extends StandardError {}
class PunycodeBigOutput extends StandardError {}
class PunycodeOverflow extends StandardError {}

const CONVERSION_ERRORS = Object.freeze([
  InvalidLabel,
  PunycodeBadInput,
  PunycodeBigOutput,
  PunycodeOverflow,
]);

export const IDNA = {
  InvalidLabel,
  PunycodeBadInput,
  PunycodeBigOutput,
  PunycodeOverflow,
  CONVERSION_ERRORS,

  /** @missingRailsArgs bidi_rule_broken? — PERMANENT */
  toAscii(input: string | Uint8Array | null | undefined): string {
    if (typeof input !== "string" && !(input instanceof Uint8Array)) input = rbObjAsString(input);
    if (input instanceof Uint8Array) input = forceEncoding(input.slice(), Encoding.UTF_8);
    if (input instanceof Uint8Array) throw new ArgumentError("invalid byte sequence in UTF-8");
    const empty = stringSplit(input, LABEL_SEPARATORS, -1).some(
      (label) => label !== "" && label.replace(MAPPED_TO_NOTHING, "") === "",
    );
    if (empty) {
      throw new InvalidLabel(
        "A label is empty after removing the characters nameprep maps " + "to nothing.",
      );
    }
    input = input.replace(MAPPED_TO_NOTHING, "");
    input = UnicodeNormalization.normalize(input, "nfkc");
    input = input.replaceAll("\u3002", ".");
    if (UTF8_REGEX.test(input) && UTF8_REGEX_MULTIBYTE.test(input)) {
      const parts = stringSplit(unicodeDowncase(input), ".", -1);
      return parts
        .map((part) => {
          if (UTF8_REGEX.test(part) && UTF8_REGEX_MULTIBYTE.test(part)) {
            if (isBidiRuleBroken(part)) {
              throw new InvalidLabel("A label breaks the bidi rule of Section 6 of RFC 3454.");
            }
            return ACE_PREFIX + punycodeEncode(part);
          } else {
            return part;
          }
        })
        .join(".");
    } else {
      return input;
    }
  },

  toUnicode(input: string | Uint8Array | null | undefined): string {
    if (typeof input !== "string" && !(input instanceof Uint8Array)) input = rbObjAsString(input);
    if (input instanceof Uint8Array) input = forceEncoding(input.slice(), Encoding.UTF_8);
    if (input instanceof Uint8Array) throw new ArgumentError("invalid byte sequence in UTF-8");
    const parts = stringSplit(input, ".", -1).map((part) => {
      if (new RegExp(`(?:^|(?<=\\n))${ACE_PREFIX}([^\\n]+)`).test(part)) {
        try {
          const decoded = punycodeDecode(
            new RegExp(`(?:^|(?<=\\n))${ACE_PREFIX}([^\\n]+)`).exec(part)![1],
          );
          if (
            IDNA.toAscii(decoded).toLowerCase() !== part.toLowerCase() ||
            NAMEPREP_PROHIBITED.test(decoded) ||
            DISPLAY_CHANGING.test(decoded) ||
            LABEL_SEPARATORS.test(decoded) ||
            NOT_STD3.test(decoded) ||
            isBidiRuleBroken(decoded)
          ) {
            return part;
          } else {
            return decoded;
          }
        } catch (error) {
          if (
            error instanceof PunycodeBadInput ||
            error instanceof PunycodeBigOutput ||
            error instanceof PunycodeOverflow ||
            error instanceof InvalidLabel ||
            error instanceof RangeError ||
            error instanceof ArgumentError
          ) {
            return part;
          }
          throw error;
        }
      } else {
        return part;
      }
    });
    const output = parts.join(".");
    return output;
  },

  /** @deprecated */
  unicodeNormalizeKc(value: unknown): string {
    return rbObjAsString(value).normalize("NFKC");
  },
};

/** @internal */
function isBidiRuleBroken(label: string): boolean {
  if (!RAND_AL_CAT.test(label)) return false;
  return (
    L_CAT.test(label) || !RAND_AL_CAT.test([...label][0]) || !RAND_AL_CAT.test([...label].at(-1)!)
  );
}

/** @internal */
function unicodeDowncase(input: unknown): string {
  if (typeof input !== "string") input = rbObjAsString(input);
  const unpacked = unpack(input as string, "U*") as number[];
  return pack(
    unpacked.map((codepoint) => lookupUnicodeLowercase(codepoint)),
    "U*",
  );
}

/** @internal */
function lookupUnicodeLowercase(codepoint: number): number {
  const codepointData = UNICODE_DATA[codepoint];
  return codepointData ? (codepointData[UNICODE_DATA_LOWERCASE] ?? codepoint) : codepoint;
}

/** @internal */
function punycodeEncode(unicode: unknown): string {
  if (typeof unicode !== "string") unicode = rbObjAsString(unicode);
  const input = unpack(unicode as string, "U*") as number[];
  const output: number[] = [];
  const maxOut = ACE_MAX_LENGTH;

  const positions: Record<number, number[]> = {};
  const handled = new Array<number>(input.length + 1).fill(0);

  input.forEach((codepoint, j) => {
    if (isPunycodeBasic(codepoint)) {
      if (maxOut - output.length < 2) {
        throw new PunycodeBigOutput("Output would exceed the space provided.");
      }
      output.push(codepoint);
      handled[j + 1] = 1;
    } else {
      (positions[codepoint] ??= []).push(j);
    }
  });
  for (let i = 1; i <= input.length; i++) {
    const parent = i + (i & -i);
    if (parent <= input.length) handled[parent] += handled[i];
  }

  const b = output.length;
  let h = b;

  if (b > 0) output.push(PUNYCODE_DELIMITER);

  let n = PUNYCODE_INITIAL_N;
  let delta = 0;
  let bias = PUNYCODE_INITIAL_BIAS;

  for (const m of Object.keys(positions)
    .map(Number)
    .sort((x, y) => x - y)) {
    if (m - n > Math.floor((PUNYCODE_MAXINT - delta) / (h + 1))) {
      throw new PunycodeOverflow("Input needs wider integers to process.");
    }
    delta += (m - n) * (h + 1);
    n = m;

    const handledBeforePass = h;
    let counted = 0;
    for (const position of positions[n]) {
      let before = 0;
      let i = position;
      while (i > 0) {
        before += handled[i];
        i -= i & -i;
      }
      delta += before - counted;
      counted = before;

      let q = delta;
      let k = PUNYCODE_BASE;
      while (true) {
        if (output.length >= maxOut) {
          throw new PunycodeBigOutput("Output would exceed the space provided.");
        }
        const t = k <= bias ? PUNYCODE_TMIN : k >= bias + PUNYCODE_TMAX ? PUNYCODE_TMAX : k - bias;
        if (q < t) break;
        output.push(punycodeEncodeDigit(t + ((q - t) % (PUNYCODE_BASE - t))));
        q = Math.floor((q - t) / (PUNYCODE_BASE - t));
        k += PUNYCODE_BASE;
      }

      output.push(punycodeEncodeDigit(q));
      bias = punycodeAdapt(delta, h + 1, h === b);
      delta = 0;
      h += 1;
    }
    delta += handledBeforePass - counted;

    for (const position of positions[n]) {
      let i = position + 1;
      while (i <= input.length) {
        handled[i] += 1;
        i += i & -i;
      }
    }

    delta += 1;
    n += 1;
  }

  return String.fromCharCode(...output);
}

/** @internal */
function punycodeDecode(punycode: string): string {
  const input: number[] = [];
  const output: number[] = [];

  if (ACE_MAX_LENGTH * 2 < [...punycode].length) {
    throw new PunycodeBigOutput("Output would exceed the space provided.");
  }
  for (const c of new TextEncoder().encode(punycode)) {
    if (!(c >= 0 && c <= 127)) {
      throw new PunycodeBadInput("Input is invalid.");
    }
    input.push(c);
  }

  const inputLength = input.length;
  const outputLength = [UNICODE_MAX_LENGTH];

  let n = PUNYCODE_INITIAL_N;

  let out = 0;
  let i = 0;
  const maxOut = outputLength[0];
  let bias = PUNYCODE_INITIAL_BIAS;

  let b = 0;
  for (let j = 0; j < inputLength; j++) {
    if (isPunycodeDelimiter(input[j])) b = j;
  }
  if (b > maxOut) {
    throw new PunycodeBigOutput("Output would exceed the space provided.");
  }

  for (let j = 0; j < b; j++) {
    if (!isPunycodeBasic(input[j])) {
      throw new PunycodeBadInput("Input is invalid.");
    }
    output[out] = input[j];
    out += 1;
  }

  let in_ = b > 0 ? b + 1 : 0;
  while (in_ < inputLength) {
    const oldi = i;
    let w = 1;
    let k = PUNYCODE_BASE;
    while (true) {
      if (in_ >= inputLength) {
        throw new PunycodeBadInput("Input is invalid.");
      }
      const digit = punycodeDecodeDigit(input[in_]);
      in_ += 1;
      if (digit >= PUNYCODE_BASE) {
        throw new PunycodeBadInput("Input is invalid.");
      }
      if (digit > Math.floor((PUNYCODE_MAXINT - i) / w)) {
        throw new PunycodeOverflow("Input needs wider integers to process.");
      }
      i += digit * w;
      const t = k <= bias ? PUNYCODE_TMIN : k >= bias + PUNYCODE_TMAX ? PUNYCODE_TMAX : k - bias;
      if (digit < t) break;
      if (w > Math.floor(PUNYCODE_MAXINT / (PUNYCODE_BASE - t))) {
        throw new PunycodeOverflow("Input needs wider integers to process.");
      }
      w *= PUNYCODE_BASE - t;
      k += PUNYCODE_BASE;
    }

    bias = punycodeAdapt(i - oldi, out + 1, oldi === 0);

    if (Math.floor(i / (out + 1)) > PUNYCODE_MAXINT - n) {
      throw new PunycodeOverflow("Input needs wider integers to process.");
    }
    n += Math.floor(i / (out + 1));
    i %= out + 1;

    if (out >= maxOut) {
      throw new PunycodeBigOutput("Output would exceed the space provided.");
    }

    output.splice(i + 1, out - i, ...output.slice(i, out));
    output[i] = n;
    i += 1;

    out += 1;
  }

  outputLength[0] = out;

  return pack(output, "U*");
}

/** @internal */
function isPunycodeBasic(codepoint: number): boolean {
  return codepoint < 0x80;
}

/** @internal */
function isPunycodeDelimiter(codepoint: number): boolean {
  return codepoint === PUNYCODE_DELIMITER;
}

/** @internal */
function punycodeEncodeDigit(d: number): number {
  return d + 22 + 75 * (d < 26 ? 1 : 0);
}

/** @internal */
function punycodeDecodeDigit(codepoint: number): number {
  if (codepoint >= 48 && codepoint <= 57) {
    return codepoint - 22;
  } else if (codepoint >= 65 && codepoint <= 90) {
    return codepoint - 65;
  } else if (codepoint >= 97 && codepoint <= 122) {
    return codepoint - 97;
  } else {
    return PUNYCODE_BASE;
  }
}

/** @internal */
function punycodeAdapt(delta: number, numpoints: number, firsttime: boolean): number {
  delta = firsttime ? Math.floor(delta / PUNYCODE_DAMP) : Math.floor(delta / 2);
  delta += Math.floor(delta / numpoints);
  const difference = PUNYCODE_BASE - PUNYCODE_TMIN;

  let k = 0;
  while (delta > Math.floor((difference * PUNYCODE_TMAX) / 2)) {
    delta = Math.floor(delta / difference);
    k += PUNYCODE_BASE;
  }

  return k + Math.floor(((difference + 1) * delta) / (delta + PUNYCODE_SKEW));
}

Addressable.IDNA = IDNA;
