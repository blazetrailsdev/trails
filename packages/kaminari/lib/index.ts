import "./constants.generated.js";

export { Kaminari } from "./kaminari.js";
export { Config } from "./config.js";
export { ZeroPerPageOperation } from "./exceptions.js";
export { PaginatableArray } from "./models/array-extension.js";
export type { PaginateArrayOptions } from "./models/array-extension.js";
export { ActiveRecordExtension } from "./activerecord/active-record-extension.js";
export { ActiveRecordModelExtension } from "./activerecord/active-record-model-extension.js";
export {
  ActiveRecordRelationMethods,
  PaginatableWithoutCount,
} from "./activerecord/active-record-relation-methods.js";
export { ConfigurationMethods } from "./models/configuration-methods.js";
export { PageScopeMethods } from "./models/page-scope-methods.js";
export type { PageScope } from "./models/page-scope-methods.js";
export { HelperMethods, UrlHelper } from "./helpers/helper-methods.js";
export type { PaginateOptions } from "./helpers/helper-methods.js";
export { PageProxy, Paginator } from "./helpers/paginator.js";
export type { PaginatorOptions } from "./helpers/paginator.js";
export {
  FirstPage,
  Gap,
  LastPage,
  Link,
  NextPage,
  PARAM_KEY_EXCEPT_LIST,
  Page,
  PrevPage,
  Tag,
} from "./helpers/tags.js";
export type { TagOptions } from "./helpers/tags.js";
