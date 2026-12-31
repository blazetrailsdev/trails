class Crate < ApplicationRecord
  include ActiveModel::Serialization, Pundit::Authorization, AASM, Discard::Model
end
