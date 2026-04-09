# config/initializers/app_logger.rb
#
# Replaces the default Rails logger with a single $stdout logger whose format
# adapts to the running environment:
#
#   development — coloured, human-readable single lines, e.g.
#     [12:34:56.789] INFO   Player Load (1.2ms)  SELECT ...
#
#   production  — newline-delimited JSON (one object per line), e.g.
#     {"timestamp":"2026-04-09T12:34:56.789Z","level":"INFO","message":"..."}
#     Compatible with CloudWatch, Datadog, Loki, Fluentd, and any log aggregator
#     that tails stdout/stderr of the container.
#
# Log level is inherited from the environment config (development.rb sets :debug,
# test.rb sets :warn). Override at runtime with LOG_LEVEL=warn.

require 'logger'
require 'json'

module AppLogger
  LEVEL_COLORS = {
    'DEBUG' => "\e[37m",
    'INFO'  => "\e[32m",
    'WARN'  => "\e[33m",
    'ERROR' => "\e[31m",
    'FATAL' => "\e[35m"
  }.freeze
  RESET = "\e[0m"

  def self.build
    device      = $stdout
    device.sync = true  # flush on every write — critical for containers

    logger       = ActiveSupport::Logger.new(device)
    logger.level = resolve_level

    logger.formatter = Rails.env.production? ? json_formatter : pretty_formatter
    logger
  end

  def self.resolve_level
    env_level = ENV['LOG_LEVEL']
    return Logger::Severity.const_get(env_level.upcase) if env_level

    Rails.application.config.log_level
  end

  def self.pretty_formatter
    proc do |severity, time, _progname, msg|
      color = LEVEL_COLORS.fetch(severity, '')
      ts    = time.strftime('%H:%M:%S.%3N')
      "#{color}[#{ts}] #{severity.ljust(5)}#{RESET}  #{msg}\n"
    end
  end

  def self.json_formatter
    proc do |severity, time, _progname, msg|
      JSON.generate(
        timestamp: time.utc.strftime('%Y-%m-%dT%H:%M:%S.%3NZ'),
        level:     severity,
        message:   msg.is_a?(String) ? msg : msg.inspect
      ) + "\n"
    end
  end
end

Rails.logger                        = AppLogger.build
Rails.application.config.logger     = Rails.logger
ActiveRecord::Base.logger           = Rails.logger
