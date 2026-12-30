class ManifestLine < T::Struct
  const :position, Integer
  prop :label, T.nilable(String)
  prop :crates, Integer, default: 1

  def heavy? = crates > 40
end
