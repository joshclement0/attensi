class PlaythroughsController < ApplicationController
  before_action :set_player

  # GET /players/:player_id/playthroughs
  def index
    playthroughs = @player.playthroughs.order(created_at: :desc)
    render json: playthroughs
  end

  # POST /players/:player_id/playthroughs
  def create
    result = nil

    # Request SERIALIZABLE isolation only when there is no outer transaction
    # (e.g. DatabaseCleaner wraps tests in a transaction that cannot change
    # isolation mid-flight).
    isolation = ActiveRecord::Base.connection.open_transactions.zero? ? :serializable : nil
    txn_opts  = isolation ? { isolation: isolation } : {}

    begin
      ActiveRecord::Base.transaction(**txn_opts) do
        previous_score        = @player.playthroughs.order(created_at: :desc).pick(:score)
        best_ever_improvement = previous_score ? best_improvement_for(@player) : nil

        playthrough = @player.playthroughs.new(playthrough_params)

        unless playthrough.save
          result = { errors: playthrough.errors.full_messages }
          raise ActiveRecord::Rollback
        end

        Player.where(id: @player.id)
              .where('personal_best IS NULL OR personal_best < ?', playthrough.score)
              .update_all(personal_best: playthrough.score)

        current_improvement = previous_score ? (playthrough.score - previous_score) : nil
        new_personal_best   = if previous_score.nil?
                                true
                              else
                                current_improvement > (best_ever_improvement || 0)
                              end

        response_json = playthrough.as_json.merge(new_personal_best: new_personal_best)
        response_json[:personal_best_improvement] = current_improvement if new_personal_best && current_improvement
        result = { success: response_json }
      end
    rescue ActiveRecord::SerializationFailure
      render json: { error: 'Concurrent modification detected, please retry' }, status: :conflict
      return
    end

    if result&.key?(:errors)
      render json: { errors: result[:errors] }, status: :unprocessable_entity
    else
      render json: result[:success], status: :created
    end
  end

  private

  def set_player
    @player = Player.find(params[:player_id])
  rescue ActiveRecord::RecordNotFound, ActiveRecord::StatementInvalid
    render json: { error: 'Player not found' }, status: :not_found
  end

  def playthrough_params
    params.require(:playthrough).permit(:started_at, :score, :time_spent)
  end

  def best_improvement_for(player)
    rows = Playthrough.find_by_sql([<<~SQL, player.id])
      SELECT MAX(score - prev_score) AS best_improvement
      FROM (
        SELECT score, LAG(score) OVER (ORDER BY created_at ASC) AS prev_score
        FROM playthroughs
        WHERE player_id = ?
      ) pairs
      WHERE prev_score IS NOT NULL
    SQL
    rows.first&.best_improvement&.to_i
  end
end
