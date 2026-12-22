import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";

await rbAutoloadLoad(Devise, "MagicLinksController");
const DeviseMagicLinksController = Devise.MagicLinksController!;

export class CustomMagicLinksController extends DeviseMagicLinksController {
  static {
    constSet(TopLevel, "CustomMagicLinksController", this);
  }

  override async show(): Promise<void> {
    await this.redirectTo(
      (
        this as unknown as { testCustomControllersBarPath(): string }
      ).testCustomControllersBarPath(),
    );
  }
}
