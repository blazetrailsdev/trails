import { hours, include, onLoad } from "@blazetrails/activesupport";
import "@blazetrails/omniauth-facebook";
import "@blazetrails/omniauth-openid";
import { Trails } from "@blazetrails/trailties";
import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";
import { LazyLoadTestModule } from "../../lib/lazy-load-test-module.js";

Devise.setup((config) => {
  config.secretKey =
    "d9eb5171c59a4c817f68b0de27b8c1e340c2341b52cdbc60d3083d4e8958532" +
    "18dcc5f589cafde048faec956b61f864b9b5513ff9ce29bf9e5d58b0f234f8e3b";

  config.mailerSender = "please-change-me@config-initializers-devise.com";

  config.parentController = "ApplicationWithFakeEngine";

  config.caseInsensitiveKeys = ["email"];

  config.stripWhitespaceKeys = ["email"];

  config.httpAuthenticatable = true;

  config.stretches = Trails.env.isTest() ? 1 : 10;

  config.resetPasswordWithin = hours(2);

  config.pepper =
    "d142367154e5beacca404b1a6a4f8bc52c6fdcfa3ccc3cf8eb49f3458a688ee6ac3b9fae488432a3bfca863b8a90008368a9f3a3dfbe5a962e64b6ab8f3a3a1a";

  config.omniauth("facebook", "APP_ID", "APP_SECRET", { scope: "email,offline_access" });
  config.omniauth("openid");
  config.omniauth("openid", {
    name: "google",
    identifier: "https://www.google.com/accounts/o8/id",
  });

  onLoad("devise_failure_app", function (this: object) {
    include(this, LazyLoadTestModule);
  });
});
