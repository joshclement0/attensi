FactoryBot.define do
  factory :playthrough do
    association :player
    started_at  { 1.hour.ago }
    score       { 500 }
    time_spent  { 120 }
  end
end
