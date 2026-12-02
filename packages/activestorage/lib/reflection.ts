import { MacroReflection, Reflection, type Base } from "@blazetrails/activerecord";
import { classAttribute, Concern, extend, onLoad } from "@blazetrails/activesupport";
import { include, prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { NamedVariant } from "./app/models/active-storage/named-variant.js";

export class HasAttachedReflection extends MacroReflection {
  private _namedVariants?: { [k: string]: NamedVariant };

  variant(
    name: string,
    transformations: { [k: string]: NonNullable<unknown> | null },
  ): NamedVariant {
    return (this.namedVariants[name] = new NamedVariant(transformations));
  }

  get namedVariants(): { [k: string]: NamedVariant } {
    return (this._namedVariants ??= {});
  }
}

export class HasOneAttachedReflection extends HasAttachedReflection {
  get macro(): string {
    return "hasOneAttached";
  }
}

export class HasManyAttachedReflection extends HasAttachedReflection {
  get macro(): string {
    return "hasManyAttached";
  }
}

interface AttachmentHost {
  attachmentReflections: { [k: string]: HasAttachedReflection };
}

function addAttachmentReflection(
  model: typeof Base,
  name: string,
  reflection: HasAttachedReflection,
): void {
  const host = model as unknown as AttachmentHost;
  host.attachmentReflections = { ...host.attachmentReflections, [name]: reflection };
}

/** @internal */
function reflectionClassFor(this: object, macro: string): unknown {
  switch (macro) {
    case "hasOneAttached":
      return HasOneAttachedReflection;
    case "hasManyAttached":
      return HasManyAttachedReflection;
    default:
      return rbCallSuper(this, reflectionClassFor, macro);
  }
}

export const ReflectionExtension = { addAttachmentReflection, reflectionClassFor };

export const ClassMethods = {
  reflectOnAllAttachments(this: AttachmentHost): HasAttachedReflection[] {
    return Object.values(this.attachmentReflections);
  },

  reflectOnAttachment(this: AttachmentHost, attachment: string): HasAttachedReflection | null {
    const reflections = this.attachmentReflections;
    return Object.hasOwn(reflections, attachment) ? reflections[attachment] : null;
  },
};

export const ActiveRecordExtensions = { ClassMethods };
extend(ActiveRecordExtensions, Concern);
Concern.included.call(ActiveRecordExtensions, null, function (this: typeof Base) {
  classAttribute.call(this, "attachmentReflections", { instanceWriter: false, default: {} });
});

/** @inventedArm onLoad — PERMANENT */
onLoad("active_record", function (this: typeof Base) {
  include(this, ActiveRecordExtensions);
  prepend(rbObjSingletonClass(Reflection), ReflectionExtension);
});
