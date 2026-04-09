class AddPersonalBestToPlayers < ActiveRecord::Migration[7.2]
  def up
    add_column :players, :personal_best, :integer

    execute <<~SQL
      UPDATE players
      SET personal_best = (
        SELECT MAX(score)
        FROM playthroughs
        WHERE playthroughs.player_id = players.id
      )
    SQL
  end

  def down
    remove_column :players, :personal_best
  end
end
