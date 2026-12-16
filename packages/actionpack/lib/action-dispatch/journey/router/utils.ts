import { format } from "@blazetrails/ruby-compat/kernel-format";

export class UriEncoder {
  static readonly ENCODE = "%%%02X";
  static readonly EMPTY = "";
  static readonly DEC2HEX = Array.from({ length: 256 }, (_, i) => format(UriEncoder.ENCODE, i));

  static readonly ALPHA = "a-zA-Z";
  static readonly DIGIT = "0-9";
  static readonly UNRESERVED = `${UriEncoder.ALPHA}${UriEncoder.DIGIT}\\-\\._~`;
  static readonly SUB_DELIMS = "!\\$&'\\(\\)\\*\\+,;=";

  static readonly ESCAPED = /%[a-zA-Z0-9]{2}/g;

  static readonly FRAGMENT = new RegExp(
    `[^${UriEncoder.UNRESERVED}${UriEncoder.SUB_DELIMS}:@\\/?]`,
    "gu",
  );
  static readonly SEGMENT = new RegExp(
    `[^${UriEncoder.UNRESERVED}${UriEncoder.SUB_DELIMS}:@]`,
    "gu",
  );
  static readonly PATH = new RegExp(
    `[^${UriEncoder.UNRESERVED}${UriEncoder.SUB_DELIMS}:@\\/]`,
    "gu",
  );

  escapeFragment(fragment: string): string {
    return this.escape(fragment, UriEncoder.FRAGMENT);
  }

  escapePath(path: string): string {
    return this.escape(path, UriEncoder.PATH);
  }

  escapeSegment(segment: string): string {
    return this.escape(segment, UriEncoder.SEGMENT);
  }

  private escape(component: string, pattern: RegExp): string {
    return component.replace(pattern, (unsafe) => this.percentEncode(unsafe));
  }

  private percentEncode(unsafe: string): string {
    let safe = UriEncoder.EMPTY;
    for (const b of new TextEncoder().encode(unsafe)) safe += UriEncoder.DEC2HEX[b];
    return safe;
  }
}

export class Utils {
  static normalizePath(path: string | null | undefined): string {
    if (path == null) return "/";

    if (path === "/" || (path.startsWith("/") && !path.endsWith("/") && !/%|\/\//.test(path))) {
      return path;
    }

    path = `/${path}`.replace(/\/+/g, "/");

    if (path !== "/") {
      if (path.endsWith("/")) path = path.slice(0, -1);
      path = path.replace(/(%[a-f0-9]{2})/gi, (m) => m.toUpperCase());
    }

    return path;
  }

  static UriEncoder = UriEncoder;

  static readonly ENCODER = new UriEncoder();

  static escapePath(path: unknown): string {
    return Utils.ENCODER.escapePath(String(path));
  }

  static escapeSegment(segment: unknown): string {
    return Utils.ENCODER.escapeSegment(String(segment));
  }

  static escapeFragment(fragment: unknown): string {
    return Utils.ENCODER.escapeFragment(String(fragment));
  }
}
