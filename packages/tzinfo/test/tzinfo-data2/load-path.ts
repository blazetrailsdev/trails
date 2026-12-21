import { rbProvide } from "@blazetrails/ruby-compat";
import * as f0 from "./tzinfo/data.js";
import * as f1 from "./tzinfo/data/definitions/America/Argentina/Buenos_Aires.js";
import * as f2 from "./tzinfo/data/definitions/America/New_York.js";
import * as f3 from "./tzinfo/data/definitions/Australia/Melbourne.js";
import * as f4 from "./tzinfo/data/definitions/EST.js";
import * as f5 from "./tzinfo/data/definitions/Etc/GMT__m__1.js";
import * as f6 from "./tzinfo/data/definitions/Etc/GMT__p__1.js";
import * as f7 from "./tzinfo/data/definitions/Etc/UTC.js";
import * as f8 from "./tzinfo/data/definitions/Europe/Amsterdam.js";
import * as f9 from "./tzinfo/data/definitions/Europe/Andorra.js";
import * as f10 from "./tzinfo/data/definitions/Europe/London.js";
import * as f11 from "./tzinfo/data/definitions/Europe/Paris.js";
import * as f12 from "./tzinfo/data/definitions/Europe/Prague.js";
import * as f13 from "./tzinfo/data/definitions/Invalid/Incorrect_Module.js";
import * as f14 from "./tzinfo/data/definitions/UTC.js";
import * as f15 from "./tzinfo/data/indexes/countries.js";
import * as f16 from "./tzinfo/data/indexes/timezones.js";

rbProvide("tzinfo/data", f0);
rbProvide("tzinfo-data2/tzinfo/data/definitions/America/Argentina/Buenos_Aires", f1);
rbProvide("tzinfo-data2/tzinfo/data/definitions/America/New_York", f2);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Australia/Melbourne", f3);
rbProvide("tzinfo-data2/tzinfo/data/definitions/EST", f4);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Etc/GMT__m__1", f5);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Etc/GMT__p__1", f6);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Etc/UTC", f7);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Europe/Amsterdam", f8);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Europe/Andorra", f9);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Europe/London", f10);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Europe/Paris", f11);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Europe/Prague", f12);
rbProvide("tzinfo-data2/tzinfo/data/definitions/Invalid/Incorrect_Module", f13);
rbProvide("tzinfo-data2/tzinfo/data/definitions/UTC", f14);
rbProvide("tzinfo-data2/tzinfo/data/indexes/countries", f15);
rbProvide("tzinfo-data2/tzinfo/data/indexes/timezones", f16);

export const loadPath: Record<string, () => Promise<unknown>> = {
  "tzinfo/data": () => import("./tzinfo/data.js"),
  "tzinfo-data2/tzinfo/data/definitions/America/Argentina/Buenos_Aires": () =>
    import("./tzinfo/data/definitions/America/Argentina/Buenos_Aires.js"),
  "tzinfo-data2/tzinfo/data/definitions/America/New_York": () =>
    import("./tzinfo/data/definitions/America/New_York.js"),
  "tzinfo-data2/tzinfo/data/definitions/Australia/Melbourne": () =>
    import("./tzinfo/data/definitions/Australia/Melbourne.js"),
  "tzinfo-data2/tzinfo/data/definitions/EST": () => import("./tzinfo/data/definitions/EST.js"),
  "tzinfo-data2/tzinfo/data/definitions/Etc/GMT__m__1": () =>
    import("./tzinfo/data/definitions/Etc/GMT__m__1.js"),
  "tzinfo-data2/tzinfo/data/definitions/Etc/GMT__p__1": () =>
    import("./tzinfo/data/definitions/Etc/GMT__p__1.js"),
  "tzinfo-data2/tzinfo/data/definitions/Etc/UTC": () =>
    import("./tzinfo/data/definitions/Etc/UTC.js"),
  "tzinfo-data2/tzinfo/data/definitions/Europe/Amsterdam": () =>
    import("./tzinfo/data/definitions/Europe/Amsterdam.js"),
  "tzinfo-data2/tzinfo/data/definitions/Europe/Andorra": () =>
    import("./tzinfo/data/definitions/Europe/Andorra.js"),
  "tzinfo-data2/tzinfo/data/definitions/Europe/London": () =>
    import("./tzinfo/data/definitions/Europe/London.js"),
  "tzinfo-data2/tzinfo/data/definitions/Europe/Paris": () =>
    import("./tzinfo/data/definitions/Europe/Paris.js"),
  "tzinfo-data2/tzinfo/data/definitions/Europe/Prague": () =>
    import("./tzinfo/data/definitions/Europe/Prague.js"),
  "tzinfo-data2/tzinfo/data/definitions/Invalid/Incorrect_Module": () =>
    import("./tzinfo/data/definitions/Invalid/Incorrect_Module.js"),
  "tzinfo-data2/tzinfo/data/definitions/UTC": () => import("./tzinfo/data/definitions/UTC.js"),
  "tzinfo-data2/tzinfo/data/indexes/countries": () => import("./tzinfo/data/indexes/countries.js"),
  "tzinfo-data2/tzinfo/data/indexes/timezones": () => import("./tzinfo/data/indexes/timezones.js"),
};
