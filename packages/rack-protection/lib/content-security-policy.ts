import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class ContentSecurityPolicy extends Base {
  static {
    this.defaultOptions({ defaultSrc: "'self'", reportOnly: false });
  }

  static readonly DIRECTIVES: readonly string[] = Object.freeze([
    "baseUri",
    "childSrc",
    "connectSrc",
    "defaultSrc",
    "fontSrc",
    "formAction",
    "frameAncestors",
    "frameSrc",
    "imgSrc",
    "manifestSrc",
    "mediaSrc",
    "objectSrc",
    "pluginTypes",
    "referrer",
    "reflectedXss",
    "reportTo",
    "reportUri",
    "requireSriFor",
    "sandbox",
    "scriptSrc",
    "styleSrc",
    "workerSrc",
    "webrtcSrc",
    "navigateTo",
    "prefetchSrc",
  ]);

  static readonly NO_ARG_DIRECTIVES: readonly string[] = Object.freeze([
    "blockAllMixedContent",
    "disownOpener",
    "upgradeInsecureRequests",
  ]);

  cspPolicy(): string {
    const directives: string[] = [];

    for (const d of ContentSecurityPolicy.DIRECTIVES) {
      if (Object.hasOwn(this.options, d)) {
        directives.push(
          `${d.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace(/_/, "-")} ${rbObjAsString(this.options[d])}`,
        );
      }
    }

    for (const d of ContentSecurityPolicy.NO_ARG_DIRECTIVES) {
      if (Object.hasOwn(this.options, d) && this.options[d] === true) {
        directives.push(d.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
      }
    }

    return directives
      .filter((x) => x != null)
      .sort()
      .join("; ");
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;
    const reportOnly = this.options.reportOnly;
    const header =
      reportOnly != null && reportOnly !== false
        ? "content-security-policy-report-only"
        : "content-security-policy";
    if (this.isHtml(headers)) {
      const policy = hashAref(headers, header);
      if (policy == null || policy === false) hashAset(headers, header, this.cspPolicy());
    }
    return [status, headers, body];
  }
}
