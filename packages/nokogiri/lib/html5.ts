import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { forceEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

import type { Node } from "./html5/node.js";
import type { Document as Html5Document } from "./html5/document.js";
import type { DocumentFragment as Html5DocumentFragment } from "./html5/document-fragment.js";
import type { Builder as Html5Builder } from "./html5/builder.js";

export const HTML5 = {
  name: "Nokogiri::HTML5",
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document {
    return HTML5.Document.parse(...args);
  },

  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment {
    return HTML5.DocumentFragment.parse(...args);
  },

  readAndEncode(string: unknown, encoding: string | null): string {
    let str: string | Uint8Array;
    if (rbObjRespondTo(string, "read")) {
      const io = string as { read(options?: { encoding: string }): string | Uint8Array };
      str = encoding == null ? io.read() : io.read({ encoding });
    } else {
      str = rbObjAsString(string);
      /** @inventedArm instanceof — PERMANENT */
      if (encoding != null && string instanceof Uint8Array) {
        str = string.slice();
        str = forceEncoding(str, encoding);
      }
    }

    if (rbObjEncoding(str) !== Encoding.UTF_8) {
      str = HTML5.reencode(str);
    }
    /** @inventedArm instanceof — PERMANENT */
    if (str instanceof Uint8Array) {
      str = encode(str, Encoding.UTF_8, { invalid: ":replace" });
    }
    return str as string;
  },

  /** @internal */
  reencode(body: string | Uint8Array, contentType: string | null = null): string {
    if (rbObjEncoding(body) === Encoding.ASCII_8BIT) {
      const bytes = body as Uint8Array;
      let encoding: string | Encoding | null = null;

      const initialBytes = Array.from(bytes.subarray(0, 3));
      if (initialBytes[0] === 0xef && initialBytes[1] === 0xbb && initialBytes[2] === 0xbf) {
        encoding = Encoding.UTF_8;
      } else if (initialBytes[0] === 0xfe && initialBytes[1] === 0xff) {
        encoding = "UTF-16BE";
      } else if (initialBytes[0] === 0xff && initialBytes[1] === 0xfe) {
        encoding = "UTF-16LE";
      }

      if (contentType) {
        encoding ??= /charset=["']?(.*?)($|["';\s])/im.exec(contentType)?.[1] ?? null;
      }

      if (encoding == null) {
        const data = String.fromCharCode(...bytes.subarray(0, 1024)).replace(
          /<!--.*?(-->|(?=\n?$))/gs,
          "",
        );
        for (const meta of data.match(/<meta.*?>/gis) ?? []) {
          encoding ??= /charset=["']?([^>]*?)($|["'\s>])/ims.exec(meta)?.[1] ?? null;
        }
      }

      encoding ??= "ISO-8859-1";

      body = bytes.slice();
      try {
        body = forceEncoding(body, encoding);
      } catch (e) {
        if (!(e instanceof ArgumentError)) throw e;
        body = forceEncoding(body, "ISO-8859-1");
      }
    }

    return encode(body, Encoding.UTF_8) as string;
  },
} as {
  name: string;
  parse(...args: Parameters<typeof Html5Document.parse>): Html5Document;
  fragment(...args: Parameters<typeof Html5DocumentFragment.parse>): Html5DocumentFragment;
  readAndEncode(string: unknown, encoding: string | null): string;
  /** @internal */
  reencode(body: string | Uint8Array, contentType?: string | null): string;
  Node: typeof Node;
  Builder: typeof Html5Builder;
  DocumentFragment: typeof Html5DocumentFragment;
  Document: typeof Html5Document;
  QuirksMode: { NO_QUIRKS: number; QUIRKS: number; LIMITED_QUIRKS: number };
};
