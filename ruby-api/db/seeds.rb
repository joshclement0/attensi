# If a previous seed run was interrupted (partial data), start clean.
if Player.count > 0 && Player.count < 15
  puts "Partial seed detected (#{Player.count} player(s)). Cleaning up..."
  Player.delete_all
end

if Player.count.zero?
  puts "Seeding database with 15 players and ~20 playthroughs each..."

  now = Time.current

  star_trek_names = [
    'James Kirk', 'Spock', 'Leonard McCoy', 'Montgomery Scott',
    'Hikaru Sulu', 'Nyota Uhura', 'Pavel Chekov', 'Jean-Luc Picard',
    'William Riker', 'Data', 'Deanna Troi', 'Geordi La Forge',
    'Worf', 'Beverly Crusher', 'Benjamin Sisko'
  ]

  star_trek_names.each do |player_name|
    player    = Player.create!(name: player_name)
    base_score = rand(100..300)
    step       = rand(10..25)

    20.times do |j|
      # Spread playthroughs evenly across 28 days, oldest first, with ±18h jitter.
      # Clamp so that started_at is always at least 60 seconds in the past.
      nominal_seconds_ago = (27.0 - (j * 27.0 / 19.0)) * 86_400
      jitter_seconds      = rand(-64_800..64_800)
      seconds_ago         = [nominal_seconds_ago + jitter_seconds, 60].max
      started_at          = now - seconds_ago

      score      = [base_score + (j * step) + rand(-15..15), 1].max
      time_spent = rand(60..600)

      Playthrough.create!(
        player:     player,
        started_at: started_at,
        score:      score,
        time_spent: time_spent,
        created_at: started_at,
        updated_at: started_at
      )
    end

    player.update_column(:personal_best, player.playthroughs.maximum(:score))
  end

  puts "Done! Seeded #{Player.count} players with #{Playthrough.count} playthroughs."
else
  puts "Database already has #{Player.count} player(s) — skipping seed."
end
