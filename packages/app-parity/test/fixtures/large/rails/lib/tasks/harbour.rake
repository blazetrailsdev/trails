namespace :harbour do
  task dredge: :environment do
    Vessel.berthed.find_each(&:touch)
  end
end
