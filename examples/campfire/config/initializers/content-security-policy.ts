import { Trails } from "@blazetrails/trailties";

if (process.env.DISABLE_CONTENT_SECURITY_POLICY !== "true") {
  Trails.application.config.contentSecurityPolicy((policy) => {
    policy.scriptSrc(":self");
    policy.objectSrc(":none");
    policy.baseUri(":self");
  });
}
