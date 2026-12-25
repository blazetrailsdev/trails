class Book < ApplicationRecord
  scope :published, -> { where(published: true) }

  def self.slug_for(title) = title.parameterize

  def pressable?
    pages.any?
  end

  def cover_url
  end
end
