class Sailor < ApplicationRecord; has_many :vessels, foreign_key: :captain_id; end
