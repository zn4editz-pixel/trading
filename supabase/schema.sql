-- Core schemas for financial AI analytics tracking
CREATE TABLE public.market_ai_reports (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    market_type TEXT NOT NULL, -- 'INDIAN' | 'INTERNATIONAL'
    report_type TEXT NOT NULL, -- 'EOD' | 'HIDDEN_GEM' | 'VALUATION' | 'VELOCITY' | 'NEWS_ALPHA'
    ticker TEXT,
    company_name TEXT,
    payload JSONB NOT NULL
);

CREATE TABLE public.savings_engine_state (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    capital_amount NUMERIC NOT NULL,
    risk_level TEXT NOT NULL,
    holding_period_months INT NOT NULL
);

ALTER TABLE public.market_ai_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_engine_state ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Master Access Reports" ON public.market_ai_reports FOR ALL TO authenticated USING (true);
CREATE POLICY "Admin Master Access Savings" ON public.savings_engine_state FOR ALL TO authenticated USING (true);
