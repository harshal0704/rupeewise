-- RupeeWise Enhanced Schema
-- Run this after the base schema

-- Paper Trading Journal
CREATE TABLE IF NOT EXISTS paper_trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  entry_price NUMERIC NOT NULL,
  quantity NUMERIC NOT NULL,
  entry_date TIMESTAMPTZ DEFAULT NOW(),
  exit_price NUMERIC,
  exit_date TIMESTAMPTZ,
  stop_loss NUMERIC,
  target_price NUMERIC,
  position_type TEXT DEFAULT 'long' CHECK (position_type IN ('long', 'short')),
  option_type TEXT CHECK (option_type IN ('call', 'put', NULL)),
  strike_price NUMERIC,
  premium NUMERIC,
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Price Alerts
CREATE TABLE IF NOT EXISTS price_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('above', 'below', 'percent_change', 'crosses')),
  threshold NUMERIC NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  is_triggered BOOLEAN DEFAULT FALSE,
  triggered_at TIMESTAMPTZ,
  notification_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Custom Strategies
CREATE TABLE IF NOT EXISTS strategies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  rules JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN DEFAULT FALSE,
  backtest_results JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Portfolio Performance History
CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  total_value NUMERIC NOT NULL,
  total_invested NUMERIC NOT NULL,
  day_change NUMERIC DEFAULT 0,
  day_change_percent NUMERIC DEFAULT 0,
  snapshot_date DATE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Watchlist with Alerts
CREATE TABLE IF NOT EXISTS watchlist_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  current_price NUMERIC,
  alert_price NUMERIC,
  alert_type TEXT CHECK (alert_type IN ('above', 'below', 'change_percent')),
  change_threshold NUMERIC,
  is_active BOOLEAN DEFAULT TRUE,
  is_triggered BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE paper_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE portfolio_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlist_alerts ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can manage own paper trades"
  ON paper_trades FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage own price alerts"
  ON price_alerts FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage own strategies"
  ON strategies FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage own portfolio snapshots"
  ON portfolio_snapshots FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage own watchlist alerts"
  ON watchlist_alerts FOR ALL
  USING (user_id = auth.uid());

-- Indexes for performance
CREATE INDEX idx_paper_trades_user ON paper_trades(user_id);
CREATE INDEX idx_paper_trades_symbol ON paper_trades(symbol);
CREATE INDEX idx_paper_trades_status ON paper_trades(status);
CREATE INDEX idx_paper_trades_date ON paper_trades(entry_date DESC);

CREATE INDEX idx_price_alerts_user ON price_alerts(user_id);
CREATE INDEX idx_price_alerts_active ON price_alerts(is_active) WHERE is_active = TRUE;

CREATE INDEX idx_strategies_user ON strategies(user_id);
CREATE INDEX idx_portfolio_snapshots_user_date ON portfolio_snapshots(user_id, snapshot_date DESC);