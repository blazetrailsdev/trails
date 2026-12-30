import "../constants.secret.generated.js";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Base } from "../command/base.js";

export class SecretCommand extends Base {
  static {
    this.desc(
      "secret",
      "Generate a cryptographically secure secret key (this is typically used to generate a secret for cookie sessions).",
    );
    this.methodAdded("perform");
  }

  perform(): void {
    STDOUT.puts(SecureRandom.hex(64));
  }
}
