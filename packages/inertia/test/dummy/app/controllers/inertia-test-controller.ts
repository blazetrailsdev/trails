import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { ApplicationController, type UrlHelpers } from "./application-controller.js";

export class MyError {
  toHash() {
    return { uh: "oh" };
  }
}

export class InertiaTestController extends ApplicationController {
  static {
    this.layout("conditional", { only: ["withDifferentLayout"] });
  }

  /** @internal */
  private get urlHelpers(): UrlHelpers {
    return this as unknown as UrlHelpers;
  }

  async emptyTest(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent" });
  }

  async withDifferentLayout(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent" });
  }

  async withInlineLayout(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", layout: "testing" });
  }

  async withoutLayout(): Promise<void> {
    await this.render({ inertia: "EmptyTestComponent", layout: false });
  }

  async redirectTest(): Promise<void> {
    await this.redirectTo(Symbol.for("empty_test"));
  }

  async externalRedirectTest(): Promise<void> {
    await this.redirectTo("http://external-website.com/some_path", { allowOtherHost: true });
  }

  async externalRedirectWithCookieTest(): Promise<void> {
    this.cookies().set("external_cookie", "hello");
    await this.redirectTo("http://external-website.com/some_path", { allowOtherHost: true });
  }

  async sameOriginRedirectTest(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestUrl());
  }

  async externalRedirectWithInertiaErrorsTest(): Promise<void> {
    await this.redirectTo("http://external-website.com/some_path", {
      allowOtherHost: true,
      inertia: { errors: { uh: "oh" } },
    });
  }

  async fragmentRedirectTest(): Promise<void> {
    await this.redirectTo(`${this.urlHelpers.emptyTestPath()}#section`, {
      notice: "Saved!",
      inertia: { errors: { uh: "oh" } },
    });
  }

  async fullPageRedirectTest(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), { inertia: { fullPage: true } });
  }

  async fullPageRedirectWithCookieTest(): Promise<void> {
    this.cookies().set("full_page_cookie", "hello");
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      notice: "converted",
      inertia: { fullPage: true },
    });
  }

  async invalidFullPageRedirectTest(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      status: 307,
      inertia: { fullPage: true },
    });
  }

  async locationHeaderTest(): Promise<void> {
    await this.head(kernelInteger(this.params.get("status") ?? 302) as number, {
      location: this.params.get("url") as string,
    });
  }

  async inertiaRequestTest(): Promise<void> {
    if (this.request.isInertia()) {
      await this.head(202);
    } else {
      await this.head(200);
    }
  }

  async sessionLoadedRequestTest(): Promise<void> {
    await this.session.set("xsrf_cookie_refresh_test", true);
    await this.head(200);
  }

  async httpCacheTest(): Promise<void> {
    await this.freshWhen(null, { etag: "v1" });
    if (!this.performed) await this.head(":ok");
  }

  async inertiaPartialRequestTest(): Promise<void> {
    if (this.request.isInertiaPartial()) {
      await this.head(202);
    } else {
      await this.head(200);
    }
  }

  async nonInertiafied(): Promise<void> {
    await this.render({ plain: "hey" });
  }

  async myLocation(): Promise<void> {
    await this.inertiaLocation(this.urlHelpers.emptyTestPath());
  }

  async myExternalLocation(): Promise<void> {
    await this.inertiaLocation("http://external-website.com/some_path");
  }

  async redirectWithInertiaErrors(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      inertia: { errors: { uh: "oh" } },
    });
  }

  async redirectWithStatusAndInertiaErrors(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      status: Number(this.params.get("status")),
      inertia: { errors: { uh: "oh" } },
    });
  }

  async redirectWithNonHashInertiaErrors(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), { inertia: { errors: "uh oh" } });
  }

  async redirectWithInertiaErrorObject(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      inertia: { errors: new MyError() },
    });
  }

  async redirectBackWithInertiaErrors(): Promise<void> {
    await this.redirectBack({
      fallbackLocation: this.urlHelpers.emptyTestPath(),
      inertia: { errors: { go: "back!" } },
    });
  }

  async redirectBackOrToWithInertiaErrors(): Promise<void> {
    await this.redirectBackOrTo(this.urlHelpers.emptyTestPath(), {
      inertia: { errors: { go: "back!" } },
    });
  }

  async error404(): Promise<void> {
    await this.render({ inertia: "ErrorComponent", status: 404 });
  }

  async error500(): Promise<void> {
    await this.render({ inertia: "ErrorComponent", status: 500 });
  }

  async contentTypeTest(): Promise<void> {
    await this.respondTo((format) => {
      format.html(() => this.render({ inertia: "EmptyTestComponent" }));
      format.xml(() => this.render({ xml: [1, 2, 3] }));
    });
  }

  async redirectToShareTest(): Promise<void> {
    await this.redirectTo(this.urlHelpers.sharePath());
  }

  async redirectWithInertiaFlash(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      flash: { inertia: { toast: "Hello!" } },
    });
  }

  async redirectWithInertiaFlashAndErrors(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      flash: { inertia: { toast: "Saved!" } },
      inertia: { errors: { name: "is required" } },
    });
  }

  async doubleRedirectWithFlash(): Promise<void> {
    (await this.flash).inertia.set("first", "first flash");
    await this.redirectTo(this.urlHelpers.redirectWithInertiaFlashPath());
  }

  async renderWithInertiaFlashMethod(): Promise<void> {
    (await this.flash).inertia.set("success", "Item saved!");
    (await this.flash).inertia.set("notice", "Changes applied");
    await this.render({ inertia: "EmptyTestComponent" });
  }

  async renderWithInertiaFlashNow(): Promise<void> {
    (await this.flash).now.inertia.set("temporary", "current request only");
    await this.render({ inertia: "EmptyTestComponent" });
  }

  async redirectWithKeptInertiaFlashNow(): Promise<void> {
    (await this.flash).now.inertia.set("kept", "this was .now but kept");
    (await this.flash).keep("inertia");
    await this.redirectTo(this.urlHelpers.emptyTestPath());
  }

  async redirectWithRailsNotice(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), { notice: "Created!" });
  }

  async redirectWithRailsAlert(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), { alert: "Something went wrong" });
  }

  async redirectWithMixedFlash(): Promise<void> {
    (await this.flash).set("notice", "Notice!");
    (await this.flash).inertia.set("custom", "custom value");
    await this.redirectTo(this.urlHelpers.emptyTestPath());
  }

  async redirectWithNonAllowlistedKey(): Promise<void> {
    (await this.flash).set("secret_token", "super_secret");
    (await this.flash).set("notice", "Safe notice");
    await this.redirectTo(this.urlHelpers.emptyTestPath());
  }

  async redirectWithFlashInertiaHash(): Promise<void> {
    await this.redirectTo(this.urlHelpers.emptyTestPath(), {
      flash: { inertia: { toast: "Rails style!" } },
    });
  }
}
