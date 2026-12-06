/**
 * `uri.rb` (`vendor/ruby/v3.3.11/lib/uri.rb:91-101`), which requires the scheme files so
 * that `URI.parse` can answer their classes. Requiring `uri/https` pulls in
 * `uri/http` and `uri/generic` behind it, exactly as MRI's requires do
 * (`vendor/ruby/v3.3.11/lib/uri/https.rb:10`, `vendor/ruby/v3.3.11/lib/uri/http.rb:10`).
 */
export {
  URI,
  BadURIError,
  Error,
  InvalidComponentError,
  InvalidURIError,
  kernelURI,
  Util,
} from "./uri/common.js";
export { DEFAULT_PARSER, RFC2396_PARSER, RFC3986_PARSER } from "./uri/common.js";
export { RFC2396Parser } from "./uri/rfc2396-parser.js";
export { Generic } from "./uri/generic.js";
export { HTTP } from "./uri/http.js";
export { HTTPS } from "./uri/https.js";
export { FTP } from "./uri/ftp.js";
export { File } from "./uri/file.js";
export { MailTo } from "./uri/mailto.js";
export { WS } from "./uri/ws.js";
export { WSS } from "./uri/wss.js";
export { LDAP } from "./uri/ldap.js";
export { LDAPS } from "./uri/ldaps.js";
