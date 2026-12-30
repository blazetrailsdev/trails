module Berthed
  def self.included(base)
    base.scope :berthed, -> { where.not(berth: nil) }
    base.validates :berth, length: { maximum: 8 }
  end
end
