class ReportsController < ApplicationController
  # GET /weekly_summary?week=2026-04-07&sort=score
  def weekly_summary
    date    = params[:week] ? Date.parse(params[:week]) : Date.today
    sort_by = %w[score duration].include?(params[:sort]) ? params[:sort] : 'score'
    rows    = Player.weekly_summary(date, sort_by: sort_by)
    render json: rows
  rescue ArgumentError
    render json: { error: 'Invalid week date format. Use YYYY-MM-DD.' }, status: :bad_request
  end

  # GET /impact_report
  def impact_report
    render json: Player.impact_report
  end

  # GET /weekly_impact_report?week=2026-04-07
  def weekly_impact_report
    date = params[:week] ? Date.parse(params[:week]) : Date.today
    render json: Player.weekly_impact_report(date)
  rescue ArgumentError
    render json: { error: 'Invalid week date format. Use YYYY-MM-DD.' }, status: :bad_request
  end
end
