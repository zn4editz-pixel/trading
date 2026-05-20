-- Run this in Supabase Dashboard → SQL Editor
-- Creates all tables for the AI trading dashboard

-- 1. Predictions (core)
CREATE TABLE IF NOT EXISTS predictions (
  id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'AI_QUANT',
  created_at BIGINT NOT NULL,
  prediction_type TEXT NOT NULL,
  direction TEXT NOT NULL,
  bullish_prob REAL NOT NULL DEFAULT 50,
  bearish_prob REAL NOT NULL DEFAULT 50,
  confidence REAL NOT NULL DEFAULT 30,
  entry_price REAL NOT NULL,
  target_price REAL NOT NULL DEFAULT 0,
  stop_loss REAL,
  expected_volatility REAL NOT NULL DEFAULT 30,
  market_condition TEXT NOT NULL DEFAULT '',
  regime TEXT NOT NULL DEFAULT '',
  sentiment_score REAL NOT NULL DEFAULT 50,
  reasoning TEXT[] NOT NULL DEFAULT '{}',
  daily_direction TEXT,
  daily_confidence REAL,
  weekly_direction TEXT,
  weekly_confidence REAL,
  signal_quality TEXT,
  target_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_at BIGINT,
  actual_price REAL,
  result TEXT,
  accuracy_percent REAL,
  deviation_percent REAL,
  failure_analysis JSONB,
  self_analysis JSONB,
  strongest_indicators TEXT[] NOT NULL DEFAULT '{}',
  conflicting_indicators TEXT[] NOT NULL DEFAULT '{}',
  user_id TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS idx_predictions_ticker ON predictions(ticker);
CREATE INDEX IF NOT EXISTS idx_predictions_created ON predictions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_resolved ON predictions(resolved);

-- 2. Prediction results
CREATE TABLE IF NOT EXISTS prediction_results (
  id TEXT PRIMARY KEY,
  prediction_id TEXT NOT NULL REFERENCES predictions(id),
  ticker TEXT NOT NULL,
  expected_direction TEXT NOT NULL,
  actual_direction TEXT NOT NULL,
  expected_price REAL NOT NULL,
  actual_price REAL NOT NULL,
  confidence REAL NOT NULL,
  accuracy_percent REAL,
  deviation_percent REAL,
  result TEXT NOT NULL,
  volatility_adjusted_score REAL,
  created_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS idx_pred_results_pred ON prediction_results(prediction_id);

-- 3. Indicator snapshots
CREATE TABLE IF NOT EXISTS indicator_snapshots (
  id TEXT PRIMARY KEY,
  prediction_id TEXT NOT NULL REFERENCES predictions(id),
  ticker TEXT NOT NULL,
  rsi REAL NOT NULL DEFAULT 50,
  macd_line REAL NOT NULL DEFAULT 0,
  macd_signal REAL NOT NULL DEFAULT 0,
  macd_histogram REAL NOT NULL DEFAULT 0,
  adx REAL NOT NULL DEFAULT 25,
  bollinger_width REAL NOT NULL DEFAULT 5,
  bollinger_position REAL NOT NULL DEFAULT 0.5,
  atr REAL NOT NULL DEFAULT 0,
  atr_ratio REAL NOT NULL DEFAULT 0,
  supertrend_direction TEXT NOT NULL DEFAULT 'up',
  stoch_rsi REAL NOT NULL DEFAULT 50,
  ema20 REAL NOT NULL DEFAULT 0,
  ema50 REAL NOT NULL DEFAULT 0,
  volume_ratio REAL NOT NULL DEFAULT 1,
  price_vs_vwap REAL NOT NULL DEFAULT 0,
  dist_to_support REAL NOT NULL DEFAULT 0,
  dist_to_resistance REAL NOT NULL DEFAULT 0,
  volatility_state TEXT NOT NULL DEFAULT 'normal',
  created_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS idx_ind_snap_pred ON indicator_snapshots(prediction_id);

-- 4. Market regimes
CREATE TABLE IF NOT EXISTS market_regimes (
  id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  regime TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0,
  indicators JSONB NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  snapshot JSONB,
  created_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS idx_mkt_reg_ticker ON market_regimes(ticker);

-- 5. AI decision logs
CREATE TABLE IF NOT EXISTS ai_decision_logs (
  id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  decision_type TEXT NOT NULL,
  input_data JSONB,
  output_data JSONB,
  confidence REAL NOT NULL DEFAULT 0,
  was_correct BOOLEAN,
  latency_ms REAL NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 6. Indicator performance
CREATE TABLE IF NOT EXISTS indicator_performance (
  id TEXT PRIMARY KEY,
  indicator_name TEXT NOT NULL UNIQUE,
  total_occurrences INTEGER NOT NULL DEFAULT 0,
  correct_predictions INTEGER NOT NULL DEFAULT 0,
  wrong_predictions INTEGER NOT NULL DEFAULT 0,
  accuracy REAL NOT NULL DEFAULT 0,
  avg_confidence_when_present REAL NOT NULL DEFAULT 0,
  best_regime TEXT NOT NULL DEFAULT '',
  worst_regime TEXT NOT NULL DEFAULT '',
  regime_accuracy JSONB NOT NULL DEFAULT '{}',
  last_updated BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 7. Confidence history
CREATE TABLE IF NOT EXISTS confidence_history (
  id TEXT PRIMARY KEY,
  bucket_label TEXT NOT NULL,
  bucket_start REAL NOT NULL,
  bucket_end REAL NOT NULL,
  total_predictions INTEGER NOT NULL DEFAULT 0,
  correct_predictions INTEGER NOT NULL DEFAULT 0,
  accuracy REAL NOT NULL DEFAULT 0,
  avg_confidence REAL NOT NULL DEFAULT 0,
  gap REAL NOT NULL DEFAULT 0,
  last_updated BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 8. AI learning reports
CREATE TABLE IF NOT EXISTS ai_learning_reports (
  id TEXT PRIMARY KEY,
  report_type TEXT NOT NULL,
  snapshot JSONB,
  accuracy_trend JSONB,
  confidence_trend JSONB,
  indicator_ranking JSONB,
  regime_accuracy JSONB,
  sector_accuracy JSONB,
  failure_patterns JSONB,
  top_lessons TEXT[] NOT NULL DEFAULT '{}',
  recommendations TEXT[] NOT NULL DEFAULT '{}',
  generated_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 9. Trust metrics
CREATE TABLE IF NOT EXISTS trust_metrics (
  id TEXT PRIMARY KEY,
  total_predictions INTEGER NOT NULL DEFAULT 0,
  successful_predictions INTEGER NOT NULL DEFAULT 0,
  failed_predictions INTEGER NOT NULL DEFAULT 0,
  partial_predictions INTEGER NOT NULL DEFAULT 0,
  pending_resolutions INTEGER NOT NULL DEFAULT 0,
  daily_accuracy REAL NOT NULL DEFAULT 0,
  weekly_accuracy REAL NOT NULL DEFAULT 0,
  monthly_accuracy REAL NOT NULL DEFAULT 0,
  confidence_reliability REAL NOT NULL DEFAULT 0,
  sector_accuracy JSONB NOT NULL DEFAULT '{}',
  avg_accuracy REAL NOT NULL DEFAULT 0,
  avg_deviation REAL NOT NULL DEFAULT 0,
  trust_score REAL NOT NULL DEFAULT 0,
  avg_confidence REAL NOT NULL DEFAULT 0,
  confidence_accuracy_gap REAL NOT NULL DEFAULT 0,
  best_sectors TEXT[] NOT NULL DEFAULT '{}',
  weakest_sectors TEXT[] NOT NULL DEFAULT '{}',
  trend TEXT NOT NULL DEFAULT 'STABLE',
  avg_pnl REAL NOT NULL DEFAULT 0,
  computed_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 10. Volatility events
CREATE TABLE IF NOT EXISTS volatility_events (
  id TEXT PRIMARY KEY,
  ticker TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'MEDIUM',
  atr_spike REAL NOT NULL DEFAULT 0,
  price_change_pct REAL NOT NULL DEFAULT 0,
  volume_spike REAL NOT NULL DEFAULT 0,
  snapshot JSONB,
  created_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 11. Sector performance
CREATE TABLE IF NOT EXISTS sector_performance (
  id TEXT PRIMARY KEY,
  sector TEXT NOT NULL,
  ticker TEXT NOT NULL,
  total_predictions INTEGER NOT NULL DEFAULT 0,
  correct_predictions INTEGER NOT NULL DEFAULT 0,
  accuracy REAL NOT NULL DEFAULT 0,
  avg_confidence REAL NOT NULL DEFAULT 0,
  avg_deviation REAL NOT NULL DEFAULT 0,
  last_updated BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 12. AI weight history
CREATE TABLE IF NOT EXISTS ai_weight_history (
  id TEXT PRIMARY KEY,
  indicator_name TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1,
  default_weight REAL NOT NULL DEFAULT 1,
  total_samples INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  recorded_at BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 13. AI failure patterns
CREATE TABLE IF NOT EXISTS ai_failure_patterns (
  id TEXT PRIMARY KEY,
  pattern_name TEXT NOT NULL,
  total_occurrences INTEGER NOT NULL DEFAULT 0,
  repeat_rate REAL NOT NULL DEFAULT 0,
  avg_confidence_at_failure REAL NOT NULL DEFAULT 0,
  avg_deviation_at_failure REAL NOT NULL DEFAULT 0,
  common_indicators TEXT[] NOT NULL DEFAULT '{}',
  common_regimes TEXT[] NOT NULL DEFAULT '{}',
  common_sectors TEXT[] NOT NULL DEFAULT '{}',
  severity TEXT NOT NULL DEFAULT 'MEDIUM',
  last_updated BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 14. AI knowledge
CREATE TABLE IF NOT EXISTS ai_knowledge (
  id TEXT PRIMARY KEY DEFAULT 'snapshot',
  total_predictions_analyzed INTEGER NOT NULL DEFAULT 0,
  total_resolved_predictions INTEGER NOT NULL DEFAULT 0,
  overall_accuracy REAL NOT NULL DEFAULT 0,
  avg_confidence REAL NOT NULL DEFAULT 0,
  confidence_accuracy_gap REAL NOT NULL DEFAULT 0,
  calibration_quality TEXT NOT NULL DEFAULT 'POOR',
  strongest_indicator TEXT NOT NULL DEFAULT '',
  weakest_indicator TEXT NOT NULL DEFAULT '',
  best_regime TEXT NOT NULL DEFAULT '',
  worst_regime TEXT NOT NULL DEFAULT '',
  most_reliable_sector TEXT NOT NULL DEFAULT '',
  least_reliable_sector TEXT NOT NULL DEFAULT '',
  most_common_failure_pattern TEXT NOT NULL DEFAULT '',
  learning_progress TEXT NOT NULL DEFAULT 'Initializing',
  days_active INTEGER NOT NULL DEFAULT 0,
  last_report_generated BIGINT NOT NULL DEFAULT 0,
  last_updated BIGINT NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'admin'
);

-- 15. AI evolution reports
CREATE TABLE IF NOT EXISTS ai_evolution_reports (
  id TEXT PRIMARY KEY,
  generated_at BIGINT NOT NULL,
  snapshot JSONB,
  accuracy_trend JSONB,
  confidence_trend JSONB,
  indicator_ranking JSONB,
  regime_accuracy JSONB,
  sector_accuracy JSONB,
  failure_patterns JSONB,
  top_lessons TEXT[] NOT NULL DEFAULT '{}',
  recommendations TEXT[] NOT NULL DEFAULT '{}',
  user_id TEXT NOT NULL DEFAULT 'admin'
);
