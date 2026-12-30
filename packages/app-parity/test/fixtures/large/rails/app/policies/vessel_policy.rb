class VesselPolicy < ApplicationPolicy
  def update? = record.captain == user

  class Scope < ApplicationPolicy::Scope
    def resolve = @scope.berthed
  end
end
