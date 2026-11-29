import {
  HTML5FullSanitizer,
  HTML5LinkSanitizer,
  HTML5SafeListSanitizer,
  HTML5Sanitizer,
  Sanitizer,
} from "./sanitizer.js";
import { HTML5 } from "./namespaces.js";

if (Sanitizer.isHtml5Support()) {
  HTML5.Sanitizer = HTML5Sanitizer;
  HTML5.FullSanitizer = HTML5FullSanitizer;
  HTML5.LinkSanitizer = HTML5LinkSanitizer;
  HTML5.SafeListSanitizer = HTML5SafeListSanitizer;
}

export { HTML5 };
