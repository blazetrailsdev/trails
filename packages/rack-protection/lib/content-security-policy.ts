import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { camelized, rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class ContentSecurityPolicy extends Base {
  static {
    this.defaultOptions({ defaultSrc: "'self'", reportOnly: false });
  }

  static readonly DIRECTIVES: readonly string[] = Object.freeze([
    "base_uri",
    "child_src",
    "connect_src",
    "default_src",
    "font_src",
    "form_action",
    "frame_ancestors",
    "frame_src",
    "img_src",
    "manifest_src",
    "media_src",
    "object_src",
    "plugin_types",
    "referrer",
    "reflected_xss",
    "report_to",
    "report_uri",
    "require_sri_for",
    "sandbox",
    "script_src",
    "style_src",
    "worker_src",
    "webrtc_src",
    "navigate_to",
    "prefetch_src",
  ]);

  static readonly NO_ARG_DIRECTIVES: readonly string[] = Object.freeze([
    "block_all_mixed_content",
    "disown_opener",
    "upgrade_insecure_requests",
  ]);

  cspPolicy(): string {
    const directives: string[] = [];

    for (const d of ContentSecurityPolicy.DIRECTIVES) {
      if (Object.hasOwn(this.options, camelized(d))) {
        directives.push(`${d.replace(/_/, "-")} ${this.options[camelized(d)]}`);
      }
    }

    for (const d of ContentSecurityPolicy.NO_ARG_DIRECTIVES) {
      if (Object.hasOwn(this.options, camelized(d)) && this.options[camelized(d)] === true) {
        directives.push(d.replaceAll("_", "-"));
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
