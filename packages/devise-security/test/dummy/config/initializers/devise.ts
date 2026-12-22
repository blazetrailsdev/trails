import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";
import "@blazetrails/rails-email-validator";
import { Range } from "@blazetrails/ruby-compat/range";

Devise.setup((config) => {
  config.mailerSender = "please-change-me-at-config-initializers-devise@example.com";
  config.secretKey = "f08cf11a38906f531d2dfc9a2c2d671aa0021be806c21255d4";
  config.stretches = 1;
  config.caseInsensitiveKeys = ["email"];
  config.stripWhitespaceKeys = ["email"];
  config.passwordComplexity = { digit: 1, lower: 1, upper: 1 };
  config.passwordLength = new Range(7, 128);
});
