import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./access.js";
import * as m1 from "./api.js";
import * as m2 from "./attribute-assignment.js";
import * as m3 from "./attribute-methods.js";
import * as m4 from "./attribute-mutation-tracker.js";
import * as m5 from "./attribute-registration.js";
import * as m6 from "./attribute-set.js";
import * as m7 from "./attribute-set/builder.js";
import * as m8 from "./attribute-set/yaml-encoder.js";
import * as m9 from "./attribute.js";
import * as m10 from "./attribute/user-provided-default.js";
import * as m11 from "./attributes.js";
import * as m12 from "./attributes/normalization.js";
import * as m13 from "./callbacks.js";
import * as m14 from "./conversion.js";
import * as m15 from "./dirty.js";
import * as m16 from "./error.js";
import * as m17 from "./errors.js";
import * as m18 from "./forbidden-attributes-protection.js";
import * as m19 from "./gem-version.js";
import * as m20 from "./model.js";
import * as m21 from "./namespaces.js";
import * as m22 from "./naming.js";
import * as m23 from "./nested-error.js";
import * as m24 from "./secure-password.js";
import * as m25 from "./serialization.js";
import * as m26 from "./serializers/json.js";
import * as m27 from "./translation.js";
import * as m28 from "./type.js";
import * as m29 from "./type/big-integer.js";
import * as m30 from "./type/binary.js";
import * as m31 from "./type/boolean.js";
import * as m32 from "./type/date-time.js";
import * as m33 from "./type/date.js";
import * as m34 from "./type/decimal.js";
import * as m35 from "./type/float.js";
import * as m36 from "./type/helpers/accepts-multiparameter-time.js";
import * as m37 from "./type/helpers/immutable.js";
import * as m38 from "./type/helpers/mutable.js";
import * as m39 from "./type/helpers/numeric.js";
import * as m40 from "./type/helpers/time-value.js";
import * as m41 from "./type/helpers/timezone.js";
import * as m42 from "./type/immutable-string.js";
import * as m43 from "./type/integer.js";
import * as m44 from "./type/registry.js";
import * as m45 from "./type/serialize-cast-value.js";
import * as m46 from "./type/string.js";
import * as m47 from "./type/time.js";
import * as m48 from "./type/value.js";
import * as m49 from "./validations.js";
import * as m50 from "./validations/absence.js";
import * as m51 from "./validations/acceptance.js";
import * as m52 from "./validations/callbacks.js";
import * as m53 from "./validations/clusivity.js";
import * as m54 from "./validations/comparability.js";
import * as m55 from "./validations/comparison.js";
import * as m56 from "./validations/confirmation.js";
import * as m57 from "./validations/exclusion.js";
import * as m58 from "./validations/format.js";
import * as m59 from "./validations/helper-methods.js";
import * as m60 from "./validations/inclusion.js";
import * as m61 from "./validations/length.js";
import * as m62 from "./validations/numericality.js";
import * as m63 from "./validations/presence.js";
import * as m64 from "./validations/resolve-value.js";
import * as m65 from "./validations/with.js";
import * as m66 from "./validator.js";

defineConstants([
  [() => m0, "Access", "ActiveModel::Access"],
  [() => m1, "API", "ActiveModel::API"],
  [() => m9, "Attribute", "ActiveModel::Attribute"],
  [() => m9, "FromDatabase", "ActiveModel::Attribute::FromDatabase"],
  [() => m9, "FromUser", "ActiveModel::Attribute::FromUser"],
  [() => m9, "Null", "ActiveModel::Attribute::Null"],
  [() => m9, "Uninitialized", "ActiveModel::Attribute::Uninitialized"],
  [() => m10, "UserProvidedDefault", "ActiveModel::Attribute::UserProvidedDefault"],
  [() => m9, "WithCastValue", "ActiveModel::Attribute::WithCastValue"],
  [() => m2, "AttributeAssignment", "ActiveModel::AttributeAssignment"],
  [() => m3, "AttributeMethods", "ActiveModel::AttributeMethods"],
  [() => m3, "AttrNames", "ActiveModel::AttributeMethods::AttrNames"],
  [() => m3, "ClassMethods", "ActiveModel::AttributeMethods::ClassMethods"],
  [
    () => m3,
    "AttributeMethodPattern",
    "ActiveModel::AttributeMethods::ClassMethods::AttributeMethodPattern",
  ],
  [
    () => m3,
    "AttributeMethod",
    "ActiveModel::AttributeMethods::ClassMethods::AttributeMethodPattern::AttributeMethod",
  ],
  [() => m4, "AttributeMutationTracker", "ActiveModel::AttributeMutationTracker"],
  [() => m5, "AttributeRegistration", "ActiveModel::AttributeRegistration"],
  [() => m5, "ClassMethods", "ActiveModel::AttributeRegistration::ClassMethods"],
  [
    () => m5,
    "PendingDecorator",
    "ActiveModel::AttributeRegistration::ClassMethods::PendingDecorator",
  ],
  [() => m5, "PendingDefault", "ActiveModel::AttributeRegistration::ClassMethods::PendingDefault"],
  [() => m5, "PendingType", "ActiveModel::AttributeRegistration::ClassMethods::PendingType"],
  [() => m11, "Attributes", "ActiveModel::Attributes"],
  [() => m11, "ClassMethods", "ActiveModel::Attributes::ClassMethods"],
  [() => m12, "Normalization", "ActiveModel::Attributes::Normalization"],
  [() => m12, "ClassMethods", "ActiveModel::Attributes::Normalization::ClassMethods"],
  [() => m12, "NormalizedValueType", "ActiveModel::Attributes::Normalization::NormalizedValueType"],
  [() => m6, "AttributeSet", "ActiveModel::AttributeSet"],
  [() => m7, "Builder", "ActiveModel::AttributeSet::Builder"],
  [() => m8, "YAMLEncoder", "ActiveModel::AttributeSet::YAMLEncoder"],
  [() => m66, "BlockValidator", "ActiveModel::BlockValidator"],
  [() => m13, "Callbacks", "ActiveModel::Callbacks"],
  [() => m14, "Conversion", "ActiveModel::Conversion"],
  [() => m14, "ClassMethods", "ActiveModel::Conversion::ClassMethods"],
  [() => m15, "Dirty", "ActiveModel::Dirty"],
  [() => m66, "EachValidator", "ActiveModel::EachValidator"],
  [() => m16, "Error", "ActiveModel::Error"],
  [() => m17, "Errors", "ActiveModel::Errors"],
  [() => m18, "ForbiddenAttributesError", "ActiveModel::ForbiddenAttributesError"],
  [() => m18, "ForbiddenAttributesProtection", "ActiveModel::ForbiddenAttributesProtection"],
  [() => m4, "ForcedMutationTracker", "ActiveModel::ForcedMutationTracker"],
  [() => m7, "LazyAttributeHash", "ActiveModel::LazyAttributeHash"],
  [() => m7, "LazyAttributeSet", "ActiveModel::LazyAttributeSet"],
  [() => m3, "MissingAttributeError", "ActiveModel::MissingAttributeError"],
  [() => m20, "Model", "ActiveModel::Model"],
  [() => m22, "ModelName", "ActiveModel::Name"],
  [() => m22, "Naming", "ActiveModel::Naming"],
  [() => m23, "NestedError", "ActiveModel::NestedError"],
  [() => m4, "NullMutationTracker", "ActiveModel::NullMutationTracker"],
  [() => m17, "RangeError", "ActiveModel::RangeError"],
  [() => m24, "SecurePassword", "ActiveModel::SecurePassword"],
  [
    () => m24,
    "InstanceMethodsOnActivation",
    "ActiveModel::SecurePassword::InstanceMethodsOnActivation",
  ],
  [() => m25, "Serialization", "ActiveModel::Serialization"],
  [() => m21, "Serializers", "ActiveModel::Serializers"],
  [() => m26, "JSON", "ActiveModel::Serializers::JSON"],
  [() => m17, "StrictValidationFailed", "ActiveModel::StrictValidationFailed"],
  [() => m27, "Translation", "ActiveModel::Translation"],
  [() => m28, null, "ActiveModel::Type"],
  [() => m29, "BigIntegerType", "ActiveModel::Type::BigInteger"],
  [() => m30, "BinaryType", "ActiveModel::Type::Binary"],
  [() => m30, "Data", "ActiveModel::Type::Binary::Data"],
  [() => m31, "BooleanType", "ActiveModel::Type::Boolean"],
  [() => m33, "DateType", "ActiveModel::Type::Date"],
  [() => m32, "DateTimeType", "ActiveModel::Type::DateTime"],
  [() => m34, "DecimalType", "ActiveModel::Type::Decimal"],
  [() => m35, "FloatType", "ActiveModel::Type::Float"],
  [() => m36, "AcceptsMultiparameterTime", "ActiveModel::Type::Helpers::AcceptsMultiparameterTime"],
  [
    () => m36,
    "InstanceMethods",
    "ActiveModel::Type::Helpers::AcceptsMultiparameterTime::InstanceMethods",
  ],
  [() => m37, "Immutable", "ActiveModel::Type::Helpers::Immutable"],
  [() => m38, "Mutable", "ActiveModel::Type::Helpers::Mutable"],
  [() => m39, "Numeric", "ActiveModel::Type::Helpers::Numeric"],
  [() => m40, "TimeValue", "ActiveModel::Type::Helpers::TimeValue"],
  [() => m41, "Timezone", "ActiveModel::Type::Helpers::Timezone"],
  [() => m42, "ImmutableStringType", "ActiveModel::Type::ImmutableString"],
  [() => m43, "IntegerType", "ActiveModel::Type::Integer"],
  [() => m44, "TypeRegistry", "ActiveModel::Type::Registry"],
  [() => m45, "SerializeCastValue", "ActiveModel::Type::SerializeCastValue"],
  [() => m45, "ClassMethods", "ActiveModel::Type::SerializeCastValue::ClassMethods"],
  [
    () => m45,
    "DefaultImplementation",
    "ActiveModel::Type::SerializeCastValue::DefaultImplementation",
  ],
  [() => m46, "StringType", "ActiveModel::Type::String"],
  [() => m47, "TimeType", "ActiveModel::Type::Time"],
  [() => m48, "ValueType", "ActiveModel::Type::Value"],
  [() => m17, "UnknownAttributeError", "ActiveModel::UnknownAttributeError"],
  [() => m49, "ValidationContext", "ActiveModel::ValidationContext"],
  [() => m49, "ValidationError", "ActiveModel::ValidationError"],
  [() => m49, "Validations", "ActiveModel::Validations"],
  [() => m50, "AbsenceValidator", "ActiveModel::Validations::AbsenceValidator"],
  [() => m51, "AcceptanceValidator", "ActiveModel::Validations::AcceptanceValidator"],
  [
    () => m51,
    "LazilyDefineAttributes",
    "ActiveModel::Validations::AcceptanceValidator::LazilyDefineAttributes",
  ],
  [() => m52, "Callbacks", "ActiveModel::Validations::Callbacks"],
  [() => m52, "ClassMethods", "ActiveModel::Validations::Callbacks::ClassMethods"],
  [() => m49, "ClassMethods", "ActiveModel::Validations::ClassMethods"],
  [() => m53, "Clusivity", "ActiveModel::Validations::Clusivity"],
  [() => m54, "Comparability", "ActiveModel::Validations::Comparability"],
  [() => m55, "ComparisonValidator", "ActiveModel::Validations::ComparisonValidator"],
  [() => m56, "ConfirmationValidator", "ActiveModel::Validations::ConfirmationValidator"],
  [() => m57, "ExclusionValidator", "ActiveModel::Validations::ExclusionValidator"],
  [() => m58, "FormatValidator", "ActiveModel::Validations::FormatValidator"],
  [() => m59, "HelperMethods", "ActiveModel::Validations::HelperMethods"],
  [() => m60, "InclusionValidator", "ActiveModel::Validations::InclusionValidator"],
  [() => m61, "LengthValidator", "ActiveModel::Validations::LengthValidator"],
  [() => m62, "NumericalityValidator", "ActiveModel::Validations::NumericalityValidator"],
  [() => m63, "PresenceValidator", "ActiveModel::Validations::PresenceValidator"],
  [() => m64, "ResolveValue", "ActiveModel::Validations::ResolveValue"],
  [() => m65, "WithValidator", "ActiveModel::Validations::WithValidator"],
  [() => m66, "Validator", "ActiveModel::Validator"],
  [() => m19, "VERSION", "ActiveModel::VERSION"],
]);
