import { isPresent } from "@blazetrails/activesupport";
import { DirectUploadsController } from "@blazetrails/activestorage/app/controllers/active-storage/direct-uploads-controller.js";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";

export class AuthenticatedDirectUploadsController extends DirectUploadsController {
  static {
    this.skipForgeryProtection();

    this.beforeAction(":_requireAuthCookie");
  }

  /** @internal */
  async _requireAuthCookie(): Promise<void> {
    if (!isPresent(this.cookies().get("auth_token"))) {
      await this.head(":unauthorized");
    }
  }
}
constSet(TopLevel, "AuthenticatedDirectUploadsController", AuthenticatedDirectUploadsController);
