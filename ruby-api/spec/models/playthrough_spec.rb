require 'rails_helper'

RSpec.describe Playthrough, type: :model do
  # ---------- Validations & Associations ----------

  describe 'validations' do
    it { is_expected.to validate_presence_of(:started_at) }
    it { is_expected.to validate_presence_of(:score) }
    it { is_expected.to validate_presence_of(:time_spent) }
    it { is_expected.to validate_numericality_of(:score).only_integer.is_greater_than_or_equal_to(0) }
    it { is_expected.to validate_numericality_of(:time_spent).only_integer.is_greater_than_or_equal_to(0) }
  end

  describe 'boundary validations' do
    it 'is valid when score is 0' do
      expect(build(:playthrough, score: 0)).to be_valid
    end

    it 'is valid when time_spent is 0' do
      expect(build(:playthrough, time_spent: 0)).to be_valid
    end

    it 'is invalid without a player' do
      pt = build(:playthrough, player: nil)
      expect(pt).not_to be_valid
      expect(pt.errors[:player]).to be_present
    end
  end

  describe 'associations' do
    it { is_expected.to belong_to(:player) }
  end

  # ---------- started_at_not_in_future ----------

  describe '#started_at_not_in_future' do
    it 'is valid when started_at is in the past' do
      pt = build(:playthrough, started_at: 1.hour.ago)
      expect(pt).to be_valid
    end

    it 'is invalid when started_at is more than 5 minutes in the future' do
      pt = build(:playthrough, started_at: 10.minutes.from_now)
      expect(pt).not_to be_valid
      expect(pt.errors[:started_at]).to include('cannot be in the future')
    end

    it 'is valid within the 5-minute clock-skew tolerance' do
      pt = build(:playthrough, started_at: 3.minutes.from_now)
      expect(pt).to be_valid
    end

    it 'is valid at exactly 5 minutes in the future (boundary edge)' do
      pt = build(:playthrough, started_at: 5.minutes.from_now)
      expect(pt).to be_valid
    end

    it 'is invalid at 5 minutes and 1 second in the future' do
      pt = build(:playthrough, started_at: (5.minutes + 1.second).from_now)
      expect(pt).not_to be_valid
    end
  end

  # ---------- .for_week ----------

  describe '.for_week' do
    let!(:player) { create(:player) }
    let(:monday)  { Date.current.beginning_of_week(:monday) }

    it 'includes playthroughs whose created_at falls within the week' do
      pt = create(:playthrough, player: player)
      pt.update_columns(created_at: monday + 2.days)
      expect(Playthrough.for_week(monday)).to include(pt)
    end

    it 'includes a playthrough whose created_at is exactly at the week start (inclusive lower bound)' do
      pt = create(:playthrough, player: player)
      pt.update_columns(created_at: monday.beginning_of_day.utc)
      expect(Playthrough.for_week(monday)).to include(pt)
    end

    it 'excludes playthroughs created before the week start' do
      pt = create(:playthrough, player: player)
      pt.update_columns(created_at: monday - 1.day)
      expect(Playthrough.for_week(monday)).not_to include(pt)
    end

    it 'excludes playthroughs created after the week end' do
      pt = create(:playthrough, player: player)
      pt.update_columns(created_at: monday + 8.days)
      expect(Playthrough.for_week(monday)).not_to include(pt)
    end

    it 'excludes a playthrough whose created_at is exactly at the week end (exclusive upper bound)' do
      pt = create(:playthrough, player: player)
      pt.update_columns(created_at: (monday + 7.days).beginning_of_day.utc)
      expect(Playthrough.for_week(monday)).not_to include(pt)
    end
  end
end
