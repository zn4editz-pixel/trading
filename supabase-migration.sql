-- Migration: Add ai_evolution_logs and resolved_predictions_archive tables
-- Run this in your Supabase SQL editor

-- Table 1: Stores indicator weight snapshots over time (AI evolution tracking)
CREATE TABLE IF NOT EXISTS ai_evolution_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  weights JSONB NOT NULL,
  default_weight NUMERIC NOT NULL DEFAULT 1.0,
  total_samples INTEGER NOT NULL DEFAULT 0,
  overall_accuracy NUMERIC DEFAULT 0,
  avg_deviation NUMERIC DEFAULT 0,
  regime TEXT DEFAULT '',
  recorded_at BIGINT NOT NULL,
  user_id UUID DEFAULT auth.uid()
);

-- Table 2: Archive for resolved predictions (persistent experience records)
CREATE TABLE IF NOT EXISTS resolved_predictions_archive (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  prediction_id TEXT NOT NULL,
  ticker TEXT NOT NULL,
  direction TEXT NOT NULL,
  result TEXT NOT NULL,
  accuracy_percent NUMERIC,
  deviation_percent NUMERIC,
  confidence NUMERIC NOT NULL,
  regime TEXT DEFAULT '',
  day_of_week INTEGER DEFAULT 0,
  session_label TEXT DEFAULT '',
  rsi NUMERIC DEFAULT 50,
  adx NUMERIC DEFAULT 20,
  macd_histogram NUMERIC DEFAULT 0,
  pct_change NUMERIC DEFAULT 0,
  entry_price NUMERIC DEFAULT 0,
  actual_price NUMERIC DEFAULT 0,
  created_at BIGINT NOT NULL,
  resolved_at BIGINT NOT NULL,
  archived_at BIGINT NOT NULL,
  user_id UUID DEFAULT auth.uid()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_evolution_logs_recorded ON ai_evolution_logs(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_evolution_logs_user ON ai_evolution_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_resolved_archive_ticker ON resolved_predictions_archive(ticker);
CREATE INDEX IF NOT EXISTS idx_resolved_archive_resolved ON resolved_predictions_archive(resolved_at DESC);
CREATE INDEX IF NOT EXISTS idx_resolved_archive_user ON resolved_predictions_archive(user_id);

-- Enable RLS
ALTER TABLE ai_evolution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE resolved_predictions_archive ENABLE ROW LEVEL SECURITY;

-- Policies: allow individual users to manage their own data
CREATE POLICY "Users can insert their own evolution logs"
  ON ai_evolution_logs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can read their own evolution logs"
  ON ai_evolution_logs FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own resolved predictions"
  ON resolved_predictions_archive FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can read their own resolved predictions"
  ON resolved_predictions_archive FOR SELECT
  USING (auth.uid() = user_id);
