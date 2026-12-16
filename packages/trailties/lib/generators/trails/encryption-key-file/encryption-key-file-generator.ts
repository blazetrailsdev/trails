import "../../../constants.trails-encryption-key-file-encryption-key-file-generator.generated.js";
import { EncryptedFile } from "@blazetrails/activesupport/encrypted-file";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Base } from "../../base.js";

export class EncryptionKeyFileGenerator extends Base {
  static {
    this.methodAdded("addKeyFile");
    this.methodAdded("addKeyFileSilently");
    this.methodAdded("ensureKeyFilesAreIgnored");
    this.methodAdded("ensureKeyFilesAreIgnoredSilently");
  }

  async addKeyFile(keyPath: string | Pathname): Promise<void> {
    keyPath = new Pathname(keyPath);

    if (!keyPath.isExist()) {
      const key = EncryptedFile.generateKey();

      this.log(`Adding ${keyPath} to store the encryption key: ${key}`);
      this.log("");
      this.log("Save this in a password manager your team can access.");
      this.log("");
      this.log(
        "If you lose the key, no one, including you, can access anything encrypted with it.",
      );

      this.log("");
      await this.addKeyFileSilently(keyPath, key);
      await this.ensureKeyFilesAreIgnored(keyPath);
      this.log("");
    }
  }

  async addKeyFileSilently(keyPath: string | Pathname, key?: string): Promise<void> {
    await this.createFile(keyPath.toString(), key ?? EncryptedFile.generateKey(), { perm: 0o600 });
    await this.ensureKeyFilesAreIgnoredSilently(keyPath);
  }

  async ensureKeyFilesAreIgnored(
    keyPath: string | Pathname,
    ignore: string = this.keyIgnore(keyPath),
  ): Promise<void> {
    if (File.isExist(".gitignore")) {
      if (!File.read(".gitignore").includes(ignore)) {
        this.log(`Ignoring ${ignore} so it won't end up in Git history:`);
        this.log("");
        await this.appendToFile(".gitignore", ignore);
        this.log("");
      }
    } else {
      this.log(`IMPORTANT: Don't commit ${keyPath}. Add this to your ignore file:`);
      this.log(ignore, "on_green");
      this.log("");
    }
  }

  async ensureKeyFilesAreIgnoredSilently(
    keyPath: string | Pathname,
    ignore: string = this.keyIgnore(keyPath),
  ): Promise<void> {
    if (File.isExist(".gitignore")) {
      if (!File.read(".gitignore").includes(ignore)) {
        await this.appendToFile(".gitignore", ignore);
      }
    }
  }

  private keyIgnore(keyPath: string | Pathname): string {
    if (!(keyPath instanceof Pathname)) keyPath = new Pathname(keyPath);
    return `\n# Ignore key files for decrypting credentials and more.\n/${keyPath.dirname().join("*.key")}\n\n`;
  }
}
