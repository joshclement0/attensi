class PlaythroughsController < ApplicationController
  before_action :set_player

  # GET /players/:player_id/playthroughs
  def index
    playthroughs = @player.playthroughs.order(created_at: :desc)
    render json: playthroughs
  end

  # POST /players/:player_id/playthroughs
  def create
    previous_score        = @player.playthroughs.order(created_at: :desc).pick(:score)
    best_ever_improvement = best_improvement_for(@player) if previous_score

    playthrough = @player.playthroughs.new(playthrough_params)
    if playthrough.save
      @player.update_columns(personal_best: playthrough.score) if @player.personal_best.nil? || playthrough.score > @player.personal_best

      if previous_score.nil?
        new_personal_best = true
      else
        current_improvement = playthrough.score - previous_score
        new_personal_best   = current_improvement > (best_ever_improvement || 0)
      end

      response_json = playthrough.as_json.merge(new_personal_best: new_personal_best)
      response_json[:personal_best_improvement] = current_improvement if new_personal_best && current_improvement
      render json: response_json, status: :created
    else
      render json: { errors: playthrough.errors.full_messages }, status: :unprocessable_entity
    end
  end

  private

  def set_player
    @player = Player.find(params[:player_id])
  rescue ActiveRecord::RecordNotFound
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
