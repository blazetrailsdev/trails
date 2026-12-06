import { classpaths } from "../classpath.js";
import { NoMethodError } from "../no-method-error.js";
import { rbObjClassname } from "../object.js";
import { InvalidComponentError, InvalidURIError, URI } from "./common.js";
import { Generic } from "./generic.js";
import type { RFC2396Parser } from "./rfc2396-parser.js";
import type { RFC3986Parser } from "./rfc3986-parser.js";

/**
 * `URI::FTP` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:22`). `new2` and `build`
 * (`ftp.rb:47,96`) are not ported, as `URI::HTTP`'s `build` is not, since
 * `Util.make_components_hash` is not.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::FTP`
 * (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:22`) ships with the interpreter.
 */
export class FTP extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:24`). */
  static override readonly DEFAULT_PORT: number | null = 21;

  /** `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:29-33`). */
  static override readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "userinfo",
    "host",
    "port",
    "path",
    "typecode",
  ]);

  /** `TYPECODE` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:42`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly TYPECODE: readonly string[] = Object.freeze(["a", "i", "d"]);

  /** `TYPECODE_PREFIX` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:45`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly TYPECODE_PREFIX = ";type=";

  protected _typecode: string | null = null;

  /** `initialize` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:133-156`). */
  constructor(
    scheme: string | null,
    userinfo: string | null,
    host: string | null,
    port: string | number | bigint | null,
    registry: string | null,
    path: string | null,
    opaque: string | null,
    query: string | null,
    fragment: string | null,
    parser?: RFC2396Parser | RFC3986Parser,
    argCheck: boolean = false,
  ) {
    if (path == null) throw new InvalidURIError("URI::InvalidURIError");
    path = path.replace(/^\//, "");
    path = path.replace(/^%2F/, "/");
    super(scheme, userinfo, host, port, registry, path, opaque, query, fragment, parser, argCheck);
    this._typecode = null;
    const tmp = this._path!.indexOf(FTP.TYPECODE_PREFIX);
    if (tmp !== -1) {
      const typecode = this._path!.slice(tmp + FTP.TYPECODE_PREFIX.length);
      this._path = this._path!.slice(0, tmp);
      if (argCheck) {
        this.typecode = typecode;
      } else {
        this.setTypecode(typecode);
      }
    }
  }

  /** `typecode` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:161`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get typecode(): string | null {
    return this._typecode;
  }

  /** `check_typecode` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:166-173`). */
  private checkTypecode(v: string | null): true {
    if (v != null && FTP.TYPECODE.includes(v)) {
      return true;
    } else {
      throw new InvalidComponentError(
        `bad typecode(expected ${FTP.TYPECODE.join(", ")}): ${v ?? ""}`,
      );
    }
  }

  /** `set_typecode` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:180-182`). */
  protected setTypecode(v: string | null): void {
    this._typecode = v;
  }

  /** `typecode=` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:208-212`). */
  set typecode(typecode: string | null) {
    this.checkTypecode(typecode);
    this.setTypecode(typecode);
  }

  /** `merge` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:214-221`). */
  override merge(oth: Generic | string): Generic {
    const tmp = super.merge(oth);
    if (!this.equals(tmp)) {
      if (!(oth instanceof FTP)) {
        throw new NoMethodError(
          `undefined method 'typecode' for an instance of ${rbObjClassname(oth)}`,
          "typecode",
        );
      }
      (tmp as FTP).setTypecode(oth.typecode);
    }
    return tmp;
  }

  /** `path` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:240-242`). */
  override get path(): string | null {
    return this._path!.replace(/^\//, "").replace(/^%2F/, "/");
  }

  override set path(v: string | null) {
    super.path = v;
  }

  /** `set_path` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:245-247`). */
  protected override setPath(v: string | null): void {
    super.setPath("/" + v!.replace(/^\//, "%2F"));
  }

  /** `to_s` (`vendor/ruby/v3.3.11/lib/uri/ftp.rb:251-263`). */
  override toString(): string {
    let savePath: string | null = null;
    if (this._typecode != null) {
      savePath = this._path;
      this._path = this._path + FTP.TYPECODE_PREFIX + this._typecode;
    }
    const str = super.toString();
    if (this._typecode != null) {
      this._path = savePath;
    }
    return str;
  }
}

URI.registerScheme("FTP", FTP);

classpaths.set(FTP, { path: "URI::FTP", permanent: true });
