import { Duration } from "@blazetrails/activesupport";
import { KeyGenerator } from "@blazetrails/activesupport/key-generator";
import { NullSerializer } from "@blazetrails/activesupport/message-encryptor";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { stdout } from "@blazetrails/ruby-compat";

const keyGenerator = new KeyGenerator("dummy", { iterations: 1000 });
const signedCookieSecret = keyGenerator.generateKey("signed cookie");
const signedCookieVerifier = new MessageVerifier(signedCookieSecret, {
  digest: "SHA1",
  serializer: NullSerializer,
});

for (let id = 1; id <= 10000; id++) {
  const token = "a".repeat(19) + String(id).padStart(5, "0");
  stdout.write(
    `${signedCookieVerifier.generate(`"${token}"`, { expiresIn: Duration.years(20), purpose: "cookie.session_token" })}\n`,
  );
}
