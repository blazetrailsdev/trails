import "../../../constants.trails-master-key-master-key-generator.generated.js";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { EncryptedFile } from "@blazetrails/activesupport/encrypted-file";
import { Base } from "../../base.js";
import { EncryptionKeyFileGenerator } from "../encryption-key-file/encryption-key-file-generator.js";

const MASTER_KEY_PATH = new Pathname("config/master.key");

export class MasterKeyGenerator extends Base {
  static {
    this.methodAdded("addMasterKeyFile");
    this.methodAdded("addMasterKeyFileSilently");
  }

  async addMasterKeyFile(): Promise<void> {
    if (!MASTER_KEY_PATH.isExist()) {
      const key = EncryptedFile.generateKey();

      this.log(`Adding ${MASTER_KEY_PATH} to store the master encryption key: ${key}`);
      this.log("");
      this.log("Save this in a password manager your team can access.");
      this.log("");
      this.log(
        "If you lose the key, no one, including you, can access anything encrypted with it.",
      );

      this.log("");
      await this.addMasterKeyFileSilently(key);
      this.log("");
    }
  }

  async addMasterKeyFileSilently(key?: string): Promise<void> {
    if (MASTER_KEY_PATH.isExist()) return;
    await this.keyFileGenerator().addKeyFileSilently(MASTER_KEY_PATH, key);
  }

  private keyFileGenerator(): EncryptionKeyFileGenerator {
    return new EncryptionKeyFileGenerator([], this.options);
  }
}
