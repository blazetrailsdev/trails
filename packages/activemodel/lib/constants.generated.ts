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
import * as m21 from "./naming.js";
import * as m22 from "./nested-error.js";
import * as m23 from "./secure-password.js";
import * as m24 from "./serialization.js";
import * as m25 from "./serializers/json.js";
import * as m26 from "./translation.js";
import * as m27 from "./type.js";
import * as m28 from "./type/big-integer.js";
import * as m29 from "./type/binary.js";
import * as m30 from "./type/boolean.js";
import * as m31 from "./type/date-time.js";
import * as m32 from "./type/date.js";
import * as m33 from "./type/decimal.js";
import * as m34 from "./type/float.js";
import * as m35 from "./type/helpers/accepts-multiparameter-time.js";
import * as m36 from "./type/helpers/immutable.js";
import * as m37 from "./type/helpers/mutable.js";
import * as m38 from "./type/helpers/numeric.js";
import * as m39 from "./type/helpers/time-value.js";
import * as m40 from "./type/helpers/timezone.js";
import * as m41 from "./type/immutable-string.js";
import * as m42 from "./type/integer.js";
import * as m43 from "./type/registry.js";
import * as m44 from "./type/serialize-cast-value.js";
import * as m45 from "./type/string.js";
import * as m46 from "./type/time.js";
import * as m47 from "./type/value.js";
import * as m48 from "./validations.js";
import * as m49 from "./validations/absence.js";
import * as m50 from "./validations/acceptance.js";
import * as m51 from "./validations/callbacks.js";
import * as m52 from "./validations/clusivity.js";
import * as m53 from "./validations/comparability.js";
import * as m54 from "./validations/comparison.js";
import * as m55 from "./validations/confirmation.js";
import * as m56 from "./validations/exclusion.js";
import * as m57 from "./validations/format.js";
import * as m58 from "./validations/helper-methods.js";
import * as m59 from "./validations/inclusion.js";
import * as m60 from "./validations/length.js";
import * as m61 from "./validations/numericality.js";
import * as m62 from "./validations/presence.js";
import * as m63 from "./validations/resolve-value.js";
import * as m64 from "./validations/with.js";
import * as m65 from "./validator.js";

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
  [() => m65, "BlockValidator", "ActiveModel::BlockValidator"],
  [() => m13, "Callbacks", "ActiveModel::Callbacks"],
  [() => m14, "Conversion", "ActiveModel::Conversion"],
  [() => m14, "ClassMethods", "ActiveModel::Conversion::ClassMethods"],
  [() => m15, "Dirty", "ActiveModel::Dirty"],
  [() => m65, "EachValidator", "ActiveModel::EachValidator"],
  [() => m16, "Error", "ActiveModel::Error"],
  [() => m17, "Errors", "ActiveModel::Errors"],
  [() => m18, "ForbiddenAttributesError", "ActiveModel::ForbiddenAttributesError"],
  [() => m18, "ForbiddenAttributesProtection", "ActiveModel::ForbiddenAttributesProtection"],
  [() => m4, "ForcedMutationTracker", "ActiveModel::ForcedMutationTracker"],
  [() => m7, "LazyAttributeHash", "ActiveModel::LazyAttributeHash"],
  [() => m7, "LazyAttributeSet", "ActiveModel::LazyAttributeSet"],
  [() => m3, "MissingAttributeError", "ActiveModel::MissingAttributeError"],
  [() => m20, "Model", "ActiveModel::Model"],
  [() => m21, "ModelName", "ActiveModel::Name"],
  [() => m21, "Naming", "ActiveModel::Naming"],
  [() => m22, "NestedError", "ActiveModel::NestedError"],
  [() => m4, "NullMutationTracker", "ActiveModel::NullMutationTracker"],
  [() => m17, "RangeError", "ActiveModel::RangeError"],
  [() => m23, "SecurePassword", "ActiveModel::SecurePassword"],
  [
    () => m23,
    "InstanceMethodsOnActivation",
    "ActiveModel::SecurePassword::InstanceMethodsOnActivation",
  ],
  [() => m24, "Serialization", "ActiveModel::Serialization"],
  [() => m25, "JSON", "ActiveModel::Serializers::JSON"],
  [() => m17, "StrictValidationFailed", "ActiveModel::StrictValidationFailed"],
  [() => m26, "Translation", "ActiveModel::Translation"],
  [() => m27, null, "ActiveModel::Type"],
  [() => m28, "BigIntegerType", "ActiveModel::Type::BigInteger"],
  [() => m29, "BinaryType", "ActiveModel::Type::Binary"],
  [() => m29, "Data", "ActiveModel::Type::Binary::Data"],
  [() => m30, "BooleanType", "ActiveModel::Type::Boolean"],
  [() => m32, "DateType", "ActiveModel::Type::Date"],
  [() => m31, "DateTimeType", "ActiveModel::Type::DateTime"],
  [() => m33, "DecimalType", "ActiveModel::Type::Decimal"],
  [() => m34, "FloatType", "ActiveModel::Type::Float"],
  [() => m35, "AcceptsMultiparameterTime", "ActiveModel::Type::Helpers::AcceptsMultiparameterTime"],
  [
    () => m35,
    "InstanceMethods",
    "ActiveModel::Type::Helpers::AcceptsMultiparameterTime::InstanceMethods",
  ],
  [() => m36, "Immutable", "ActiveModel::Type::Helpers::Immutable"],
  [() => m37, "Mutable", "ActiveModel::Type::Helpers::Mutable"],
  [() => m38, "Numeric", "ActiveModel::Type::Helpers::Numeric"],
  [() => m39, "TimeValue", "ActiveModel::Type::Helpers::TimeValue"],
  [() => m40, "Timezone", "ActiveModel::Type::Helpers::Timezone"],
  [() => m41, "ImmutableStringType", "ActiveModel::Type::ImmutableString"],
  [() => m42, "IntegerType", "ActiveModel::Type::Integer"],
  [() => m43, "TypeRegistry", "ActiveModel::Type::Registry"],
  [() => m44, "SerializeCastValue", "ActiveModel::Type::SerializeCastValue"],
  [() => m44, "ClassMethods", "ActiveModel::Type::SerializeCastValue::ClassMethods"],
  [
    () => m44,
    "DefaultImplementation",
    "ActiveModel::Type::SerializeCastValue::DefaultImplementation",
  ],
  [() => m45, "StringType", "ActiveModel::Type::String"],
  [() => m46, "TimeType", "ActiveModel::Type::Time"],
  [() => m47, "ValueType", "ActiveModel::Type::Value"],
  [() => m17, "UnknownAttributeError", "ActiveModel::UnknownAttributeError"],
  [() => m48, "ValidationContext", "ActiveModel::ValidationContext"],
  [() => m48, "ValidationError", "ActiveModel::ValidationError"],
  [() => m48, "Validations", "ActiveModel::Validations"],
  [() => m49, "AbsenceValidator", "ActiveModel::Validations::AbsenceValidator"],
  [() => m50, "AcceptanceValidator", "ActiveModel::Validations::AcceptanceValidator"],
  [
    () => m50,
    "LazilyDefineAttributes",
    "ActiveModel::Validations::AcceptanceValidator::LazilyDefineAttributes",
  ],
  [() => m51, "Callbacks", "ActiveModel::Validations::Callbacks"],
  [() => m51, "ClassMethods", "ActiveModel::Validations::Callbacks::ClassMethods"],
  [() => m48, "ClassMethods", "ActiveModel::Validations::ClassMethods"],
  [() => m52, "Clusivity", "ActiveModel::Validations::Clusivity"],
  [() => m53, "Comparability", "ActiveModel::Validations::Comparability"],
  [() => m54, "ComparisonValidator", "ActiveModel::Validations::ComparisonValidator"],
  [() => m55, "ConfirmationValidator", "ActiveModel::Validations::ConfirmationValidator"],
  [() => m56, "ExclusionValidator", "ActiveModel::Validations::ExclusionValidator"],
  [() => m57, "FormatValidator", "ActiveModel::Validations::FormatValidator"],
  [() => m58, "HelperMethods", "ActiveModel::Validations::HelperMethods"],
  [() => m59, "InclusionValidator", "ActiveModel::Validations::InclusionValidator"],
  [() => m60, "LengthValidator", "ActiveModel::Validations::LengthValidator"],
  [() => m61, "NumericalityValidator", "ActiveModel::Validations::NumericalityValidator"],
  [() => m62, "PresenceValidator", "ActiveModel::Validations::PresenceValidator"],
  [() => m63, "ResolveValue", "ActiveModel::Validations::ResolveValue"],
  [() => m64, "WithValidator", "ActiveModel::Validations::WithValidator"],
  [() => m65, "Validator", "ActiveModel::Validator"],
  [() => m19, "VERSION", "ActiveModel::VERSION"],
]);
