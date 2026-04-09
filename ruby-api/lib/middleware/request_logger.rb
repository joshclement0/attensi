# lib/middleware/request_logger.rb
#
# Rack middleware that emits one structured log line per completed HTTP request.
#
# Development output (coloured, human-readable):
#   POST   /players/42/playthroughs             → 201  12.34ms  127.0.0.1
#
# Production output (newline-delimited JSON):
#   {"timestamp":"2026-04-09T12:34:56.789Z","method":"POST","path":"/players/42/playthroughs","status":201,"duration_ms":12.34,"ip":"10.0.1.5"}
#
# --- Sampling ---
# Set LOG_SAMPLE_RATE=0.1 to log only 10 % of 2xx/3xx responses under heavy
# traffic. This keeps the log stream manageable without losing visibility into
# errors, which are always logged regardless of the sampling rate.
# Default: 1.0 (log every request).
#
# --- Health-check suppression ---
# GET /health is excluded. Container orchestrators (Docker, Kubernetes) probe
# this path every few seconds; logging it produces noise with zero signal.

require 'json'

module Middleware
  class RequestLogger
    SAMPLE_RATE    = ENV.fetch('LOG_SAMPLE_RATE', '1.0').to_f.clamp(0.0, 1.0)
    EXCLUDED_PATHS = %w[/health].freeze

    # ANSI colour ranges used in development only
    STATUS_COLOR_MAP = [
      [200..299, "\e[32m"],  # green
      [300..399, "\e[36m"],  # cyan
      [400..499, "\e[33m"],  # yellow
      [500..599, "\e[31m"]   # red
    ].freeze
    RESET = "\e[0m"

    def initialize(app)
      @app        = app
      @production = Rails.env.production?
    end

    def call(env)
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)

      status, headers, body = @app.call(env)

      duration_ms = elapsed_ms(started)
      log_request(env, status, duration_ms) unless skip?(env['PATH_INFO'], status)

      [status, headers, body]
    rescue => error
      # Unhandled exceptions bubble up (re-raised), but we capture them here
      # so the log entry is recorded before the error propagates to the next
      # middleware (e.g. the global Rails error handler).
      duration_ms = elapsed_ms(started)
      log_exception(env, error, duration_ms)
      raise
    end

    private

    def elapsed_ms(started)
      ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1_000).round(2)
    end

    # Returns true when a request should NOT be logged.
    # Rules (evaluated in order):
    #   1. Probe paths are always excluded.
    #   2. Error responses (4xx/5xx) are always logged.
    #   3. Remaining requests obey LOG_SAMPLE_RATE.
    def skip?(path, status)
      return true  if EXCLUDED_PATHS.include?(path)
      return false if status >= 400
      SAMPLE_RATE < 1.0 && rand >= SAMPLE_RATE
    end

    def log_request(env, status, duration_ms)
      method    = env['REQUEST_METHOD']
      query     = env['QUERY_STRING']
      path      = query.empty? ? env['PATH_INFO'] : "#{env['PATH_INFO']}?#{query}"
      ip        = client_ip(env)

      Rails.logger.info(format_request(method, path, status, duration_ms, ip))
    end

    def log_exception(env, error, duration_ms)
      method = env['REQUEST_METHOD']
      path   = env['PATH_INFO']
      ip     = client_ip(env)

      Rails.logger.error(format_exception(method, path, error, duration_ms, ip))
    end

    # Prefer X-Forwarded-For (set by a load balancer / reverse proxy) so that
    # the real client address is recorded, not the proxy's address.
    def client_ip(env)
      forwarded = env['HTTP_X_FORWARDED_FOR']
      forwarded ? forwarded.split(',').first.strip : env['REMOTE_ADDR']
    end

    def format_request(method, path, status, duration_ms, ip)
      if @production
        JSON.generate(
          timestamp:   utc_now,
          method:      method,
          path:        path,
          status:      status,
          duration_ms: duration_ms,
          ip:          ip
        )
      else
        color = status_color(status)
        "#{color}#{method.ljust(6)} #{path.ljust(42)} → #{status}  #{duration_ms}ms  #{ip}#{RESET}"
      end
    end

    def format_exception(method, path, error, duration_ms, ip)
      if @production
        JSON.generate(
          timestamp:   utc_now,
          method:      method,
          path:        path,
          status:      500,
          duration_ms: duration_ms,
          ip:          ip,
          error_class: error.class.name,
          error:       error.message
        )
      else
        "\e[31mEXCEPTION #{method} #{path} — " \
          "#{error.class}: #{error.message} (#{duration_ms}ms) [#{ip}]\e[0m"
      end
    end

    def utc_now
      Time.now.utc.strftime('%Y-%m-%dT%H:%M:%S.%3NZ')
    end

    def status_color(status)
      STATUS_COLOR_MAP.find { |range, _| range.include?(status) }&.last || ''
    end
  end
end
