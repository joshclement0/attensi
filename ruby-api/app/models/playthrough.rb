class Playthrough < ApplicationRecord
  belongs_to :player

  validates :started_at,  presence: true
  validates :score,       presence: true,
                          numericality: { only_integer: true, greater_than_or_equal_to: 0 }
  validates :time_spent,  presence: true,
                          numericality: { only_integer: true, greater_than_or_equal_to: 0 }

  validate :started_at_not_in_future

  # Returns all playthroughs whose server receipt time (created_at) falls within
  # the Monday-anchored ISO week that contains +date+, in UTC.
  scope :for_week, ->(date) {
    week_start = date.to_date.beginning_of_week(:monday).beginning_of_day.utc
    week_end   = week_start + 7.days
    where(created_at: week_start...week_end)
  }

  private

  # started_at is client-provided and should not be a future timestamp.
  # A 5-minute clock-skew tolerance is applied.
  def started_at_not_in_future
    return unless started_at.present?

    if started_at > Time.now.utc + 5.minutes
      errors.add(:started_at, "cannot be in the future")
    end
  end
end
