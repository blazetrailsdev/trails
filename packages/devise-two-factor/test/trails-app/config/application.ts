import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-mailer";
import "@blazetrails/trailties/test-unit/trailtie";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/devise";
import "@blazetrails/devise-two-factor";

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.loadDefaults("8.1");
    this.config.secretKeyBase = "4c1d9e3a7b".repeat(8);
    this.config.filterParameters.push("passw", "email", "secret", "otp");

    this.config.actionMailer.defaultUrlOptions = { host: "localhost:3000" };

    this.config.activeRecord.encryption.primaryKey = "x7VbnQk2Lw9RfTz4HsYc8MdJp3GaUe6N";
    this.config.activeRecord.encryption.deterministicKey = "Jq5WmXr8Ct2KvZy7BhNs4PfDg9LaEu3T";
    this.config.activeRecord.encryption.keyDerivationSalt = "Rf6YkTn3Hd8QwVx5GjMz2BsCp7LeAu9S";
  }
}
