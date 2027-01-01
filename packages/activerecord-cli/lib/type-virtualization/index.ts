export { virtualize, remapLine } from "./virtualize.js";
export type { VirtualizeResult, VirtualizeOptions, LineDelta } from "./virtualize.js";
export type { WalkOptions } from "./walker.js";
export { walk } from "./walker.js";
export type {
  ClassInfo,
  RuntimeCall,
  AttributeCall,
  AssociationCall,
  AssociationKind,
  ScopeCall,
  EnumCall,
} from "./walker.js";
export { CONSTANT, modelMacros, UNKNOWN } from "./model-macros.js";
export type {
  MacroArgument,
  MacroBlock,
  MacroMembers,
  MacroModel,
  ModelMacro,
  ModelMacros,
} from "./model-macros.js";
export { synthesizeDeclares } from "./synthesize.js";
export { resolveAutoImports } from "./auto-import.js";
export { collectImportedBaseDescendants } from "./import-extends-walker.js";
export { ATTRIBUTE_TYPE_MAP, tsTypeFor } from "./type-registry.js";
