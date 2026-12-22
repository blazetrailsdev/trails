import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadStr } from "@blazetrails/ruby-compat/variable";

const Admin = constSet(TopLevel, "Admin", { name: "Admin" });
rbAutoloadStr(Admin, "BaseController", `${import.meta.dirname}/admin/base-controller.ts`);
