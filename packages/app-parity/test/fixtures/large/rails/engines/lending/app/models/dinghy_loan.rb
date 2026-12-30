class DinghyLoan < ApplicationRecord
  belongs_to :sailor

  def overdue? = due_on.past?
end
