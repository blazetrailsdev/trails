class CustomsLine < ManifestLine
  const :tariff, String
  prop :cleared, T::Boolean, default: false
end
