-- TradeIntel AI — Supabase PostgreSQL Schema
-- Run this in your Supabase SQL Editor to set up the database

-- 1. Admin Users Table (single-admin setup)
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_login TIMESTAMPTZ
);

-- Enable Row Level Security
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;

-- Only allow the authenticated admin to read their own record
CREATE POLICY "Admin can read own data"
  ON admin_users
  FOR SELECT
  USING (auth.jwt() ->> 'email' = email);

-- 2. Market Data Cache Table
CREATE TABLE IF NOT EXISTS market_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  exchange TEXT NOT NULL,
  name TEXT,
  sector TEXT,
  current_price DECIMAL(12,2),
  previous_close DECIMAL(12,2),
  change DECIMAL(10,2),
  change_percent DECIMAL(6,2),
  high_52w DECIMAL(12,2),
  low_52w DECIMAL(12,2),
  volume BIGINT,
  market_cap BIGINT,
  pe_ratio DECIMAL(8,2),
  eps DECIMAL(8,2),
  dividend_yield DECIMAL(6,2),
  snapshot_time TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_market_snapshots_symbol ON market_snapshots(symbol);
CREATE INDEX idx_market_snapshots_time ON market_snapshots(snapshot_time);

ALTER TABLE market_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read market data"
  ON market_snapshots FOR SELECT
  USING (auth.role() = 'authenticated');

-- 3. AI Analysis Results Table
CREATE TABLE IF NOT EXISTS ai_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_type TEXT NOT NULL, -- 'gain_loss', 'intrinsic_value', 'hidden_gems', 'eod_summary'
  summary JSONB NOT NULL,
  raw_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX idx_ai_analyses_type ON ai_analyses(analysis_type);
CREATE INDEX idx_ai_analyses_created ON ai_analyses(created_at DESC);

ALTER TABLE ai_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read AI analyses"
  ON ai_analyses FOR SELECT
  USING (auth.role() = 'authenticated');

-- 4. Smart Capital Plans Table
CREATE TABLE IF NOT EXISTS smart_capital_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capital_amount DECIMAL(14,2) NOT NULL,
  risk_tolerance TEXT NOT NULL,
  holding_period INT NOT NULL,
  recommendations JSONB NOT NULL,
  total_projected DECIMAL(14,2),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE smart_capital_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read capital plans"
  ON smart_capital_plans FOR SELECT
  USING (auth.role() = 'authenticated');

-- 5. EOD Reports Table
CREATE TABLE IF NOT EXISTS eod_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date DATE UNIQUE NOT NULL,
  market_condition TEXT NOT NULL,
  executive_brief TEXT NOT NULL,
  top_gainers JSONB,
  top_losers JSONB,
  significant_events JSONB,
  macro_incidents JSONB,
  ipo_findings JSONB,
  ai_recommendations JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE eod_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read EOD reports"
  ON eod_reports FOR SELECT
  USING (auth.role() = 'authenticated');

-- 6. Price History Table (for charting)
CREATE TABLE IF NOT EXISTS price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  open DECIMAL(12,2),
  high DECIMAL(12,2),
  low DECIMAL(12,2),
  close DECIMAL(12,2),
  volume BIGINT,
  CONSTRAINT fk_symbol FOREIGN KEY (symbol) REFERENCES market_snapshots(symbol)
);

CREATE INDEX idx_price_history_symbol_time ON price_history(symbol, timestamp DESC);

ALTER TABLE price_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read price history"
  ON price_history FOR SELECT
  USING (auth.role() = 'authenticated');

-- 7. News & Market Intelligence Table
CREATE TABLE IF NOT EXISTS market_news (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  summary TEXT,
  source TEXT,
  category TEXT,
  impact TEXT,
  related_symbols TEXT[],
  market TEXT,
  url TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_market_news_category ON market_news(category);
CREATE INDEX idx_market_news_published ON market_news(published_at DESC);

ALTER TABLE market_news ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read market news"
  ON market_news FOR SELECT
  USING (auth.role() = 'authenticated');

-- 8. User Sessions Log
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES admin_users(id),
  ip_address TEXT,
  user_agent TEXT,
  logged_in_at TIMESTAMPTZ DEFAULT NOW(),
  logged_out_at TIMESTAMPTZ
);

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read own sessions"
  ON user_sessions FOR SELECT
  USING (auth.role() = 'authenticated');

-- Function to clean up old data (run via pg_cron or Supabase Edge Functions)
CREATE OR REPLACE FUNCTION cleanup_old_data()
RETURNS void AS $$
BEGIN
  DELETE FROM ai_analyses WHERE expires_at < NOW();
  DELETE FROM market_snapshots WHERE snapshot_time < NOW() - INTERVAL '7 days';
  DELETE FROM price_history WHERE timestamp < NOW() - INTERVAL '90 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
