class Player < ApplicationRecord
  has_many :playthroughs, dependent: :destroy

  validates :name, presence: true, length: { minimum: 1, maximum: 255 }

  # Returns each player with their aggregated score and duration for a given week,
  # ordered by the requested sort column descending.
  # Only players with at least one playthrough in the week are included.
  def self.weekly_summary(date, sort_by: :score)
    sort_column = sort_by.to_s == "duration" ? "total_duration" : "total_score"
    week_start  = date.to_date.beginning_of_week(:monday).beginning_of_day.utc
    week_end    = week_start + 7.days

    joins(:playthroughs)
      .where(playthroughs: { created_at: week_start...week_end })
      .group("players.id")
      .select(
        "players.id",
        "players.name",
        "SUM(playthroughs.score)      AS total_score",
        "SUM(playthroughs.time_spent) AS total_duration"
      )
      .order(Arel.sql("#{sort_column} DESC"))
  end

  # Returns all players who have at least one playthrough, sorted by impact descending.
  # Impact = best_score (MAX) - first_score (score of earliest created_at row).
  # DISTINCT ON is PostgreSQL-specific and intentional here.
  def self.impact_report
    find_by_sql(<<~SQL)
      SELECT
        players.id,
        players.name,
        (max_scores.best_score - first_scores.first_score) AS impact
      FROM players
      INNER JOIN (
        SELECT DISTINCT ON (player_id)
          player_id,
          score AS first_score
        FROM playthroughs
        ORDER BY player_id, created_at ASC
      ) first_scores ON first_scores.player_id = players.id
      INNER JOIN (
        SELECT player_id, MAX(score) AS best_score
        FROM playthroughs
        GROUP BY player_id
      ) max_scores ON max_scores.player_id = players.id
      ORDER BY impact DESC
    SQL
  end

  # Returns players who have at least one playthrough in the given week,
  # sorted by weekly_impact descending.
  # Weekly impact = last_score (latest created_at) − first_score (earliest created_at) within the week.
  # Can be negative. Players with only one playthrough in the week have an impact of 0.
  def self.weekly_impact_report(date)
    week_start = date.to_date.beginning_of_week(:monday).beginning_of_day.utc
    week_end   = week_start + 7.days

    find_by_sql([<<~SQL, week_start, week_end, week_start, week_end])
      SELECT
        players.id,
        players.name,
        (last_scores.last_score - first_scores.first_score) AS weekly_impact
      FROM players
      INNER JOIN (
        SELECT DISTINCT ON (player_id)
          player_id,
          score AS first_score
        FROM playthroughs
        WHERE created_at >= ? AND created_at < ?
        ORDER BY player_id, created_at ASC
      ) first_scores ON first_scores.player_id = players.id
      INNER JOIN (
        SELECT DISTINCT ON (player_id)
          player_id,
          score AS last_score
        FROM playthroughs
        WHERE created_at >= ? AND created_at < ?
        ORDER BY player_id, created_at DESC
      ) last_scores ON last_scores.player_id = players.id
      ORDER BY weekly_impact DESC
    SQL
  end
end
