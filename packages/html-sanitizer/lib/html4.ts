import "./html5.js";
import { HTML4FullSanitizer, HTML4LinkSanitizer, HTML4SafeListSanitizer } from "./sanitizer.js";
import { HTML, HTML4 } from "./namespaces.js";

HTML4.FullSanitizer = HTML4FullSanitizer;
HTML4.LinkSanitizer = HTML4LinkSanitizer;
HTML4.SafeListSanitizer = HTML4SafeListSanitizer;

HTML.FullSanitizer = HTML4.FullSanitizer;
HTML.LinkSanitizer = HTML4.LinkSanitizer;
HTML.SafeListSanitizer = HTML4.SafeListSanitizer;
HTML.WhiteListSanitizer = HTML.SafeListSanitizer;

export { HTML, HTML4 };
