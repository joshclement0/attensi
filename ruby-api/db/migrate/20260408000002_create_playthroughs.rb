class CreatePlaythroughs < ActiveRecord::Migration[7.2]
  def change
    create_table :playthroughs do |t|
      t.references :player, null: false, foreign_key: { on_delete: :cascade }

      # Stored as timestamptz so PostgreSQL normalises all values to UTC.
      # started_at is the client-provided segment start time.
      t.column :started_at, :timestamptz, null: false

      t.integer :score,      null: false
      t.integer :time_spent, null: false

      # created_at also stored as timestamptz — acts as the authoritative
      # server-side receipt timestamp (recorded_at).
      t.column :created_at, :timestamptz, null: false
      t.column :updated_at, :timestamptz, null: false
    end

    # Supports weekly_summary (week-range filter per player) and
    # impact_report (first-score lookup ordered by created_at).
    add_index :playthroughs, [:player_id, :created_at]
  end
end
