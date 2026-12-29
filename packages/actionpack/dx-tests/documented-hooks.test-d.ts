import { test } from "vitest";
import { ActionController } from "@blazetrails/actionpack";

type API = ActionController.API;
type Base = ActionController.Base;
const { API, Base } = ActionController;

test("a controller overrides Rails' documented hooks as methods that call super", () => {
  class WidgetsController extends Base {
    override resetCsrfToken(...args: Parameters<Base["resetCsrfToken"]>) {
      return super.resetCsrfToken(...args);
    }
    override commitCsrfToken(...args: Parameters<Base["commitCsrfToken"]>) {
      return super.commitCsrfToken(...args);
    }
    hooks = () => [super._normalizeArgs, super._normalizeOptions, super._processOptions];
    readers = () => [super.sendFile, super.sendData, super.cookies, super.cache];
  }
  class WidgetsApi extends API {
    override redirectTo(...args: Parameters<API["redirectTo"]>) {
      return super.redirectTo(...args);
    }
    override sendFile(...args: Parameters<API["sendFile"]>) {
      return super.sendFile(...args);
    }
    override sendData(...args: Parameters<API["sendData"]>) {
      return super.sendData(...args);
    }
  }
  void [WidgetsController, WidgetsApi];
});
