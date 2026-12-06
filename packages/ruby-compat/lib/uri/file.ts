import { classpaths } from "../classpath.js";
import { InvalidURIError, URI } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::File` (`vendor/ruby/v3.3.11/lib/uri/file.rb:10`). `build`
 * (`file.rb:53`) is not ported, as `URI::HTTP`'s is not, since
 * `Util.make_components_hash` is not.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::File`
 * (`vendor/ruby/v3.3.11/lib/uri/file.rb:10`) ships with the interpreter.
 */
export class File extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/file.rb:12`). */
  static override readonly DEFAULT_PORT: number | null = null;

  /** `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/file.rb:17-21`). */
  static override readonly COMPONENT: readonly string[] = Object.freeze(["scheme", "host", "path"]);

  /** `set_host` (`vendor/ruby/v3.3.11/lib/uri/file.rb:62-65`). */
  protected override setHost(v: string | null): void {
    if (v == null || v === "localhost") v = "";
    this._host = v;
  }

  /** `set_port` (`vendor/ruby/v3.3.11/lib/uri/file.rb:68-69`). */
  protected override setPort(_v: string | number | bigint | null): void {}

  /** `check_userinfo` (`vendor/ruby/v3.3.11/lib/uri/file.rb:72-74`). */
  protected override checkUserinfo(_user: string | null): true {
    throw new InvalidURIError("can not set userinfo for file URI");
  }

  /** `check_user` (`vendor/ruby/v3.3.11/lib/uri/file.rb:77-79`). */
  protected override checkUser(_user: string | null): boolean | null {
    throw new InvalidURIError("can not set user for file URI");
  }

  /** `check_password` (`vendor/ruby/v3.3.11/lib/uri/file.rb:82-84`). */
  protected override checkPassword(_user: string | null): boolean | null {
    throw new InvalidURIError("can not set password for file URI");
  }

  /** `set_userinfo` (`vendor/ruby/v3.3.11/lib/uri/file.rb:87-88`). */
  protected override setUserinfo(_v: string | null): null {
    return null;
  }
}

URI.registerScheme("FILE", File);

classpaths.set(File, { path: "URI::File", permanent: true });
