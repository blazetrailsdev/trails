class Vessel < ApplicationRecord
  extend T::Sig
  include Berthed

  belongs_to :captain, class_name: "Sailor"

  sig { params(name: String).returns(T::Boolean) }
  def rename(name)
    T.must(captain).touch
    update(name: name)
  end
end
