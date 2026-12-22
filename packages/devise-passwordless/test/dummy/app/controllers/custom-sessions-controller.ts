import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";

await rbAutoloadLoad(Devise.Passwordless, "SessionsController");
const DeviseSessionsController = Devise.Passwordless.SessionsController!;

export class CustomSessionsController extends DeviseSessionsController {
  static {
    constSet(TopLevel, "CustomSessionsController", this);
  }

  override async create(): Promise<void> {
    await this.redirectTo(
      (
        this as unknown as { testCustomControllersFooPath(): string }
      ).testCustomControllersFooPath(),
    );
  }
}
