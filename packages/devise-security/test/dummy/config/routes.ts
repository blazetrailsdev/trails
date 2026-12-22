import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.deviseFor("users");

  this.deviseFor("captcha_users", {
    only: ["sessions"],
    controllers: { sessions: "captcha/sessions" },
  });
  this.deviseFor("password_expired_users", {
    only: ["passwordExpired"],
    controllers: { passwordExpired: "overrides/password_expired" },
  });
  this.deviseFor("paranoid_verification_users", {
    only: ["verificationCode"],
    controllers: { paranoidVerificationCode: "overrides/paranoid_verification_code" },
  });
  this.deviseFor("security_question_users", {
    only: ["sessions", "unlocks"],
    controllers: { unlocks: "security_question/unlocks" },
  });

  this.resources("foos");
  this.resource("widgets");

  this.root({ to: "widgets#show" });
});
