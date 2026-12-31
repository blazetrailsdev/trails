class DutyLine < CustomsLine
  const :rate, Float
  const :tariff, String, override: true
end
