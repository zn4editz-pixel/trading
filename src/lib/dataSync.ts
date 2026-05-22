import { logInfo, logWarn, logError } from '@/lib/errorTracker';
import { getSupabase } from './supabase';

export type StorageBackend = 'localStorage' | 'supabase';

function detectBackend(): StorageBackend {
  if (typeof window === 'undefined') return 'localStorage';
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && url.startsWith('http') && key && key.length > 20) {
    return 'supabase';
  }
  return 'localStorage';
}

const backend: StorageBackend = detectBackend();
let _initialized = false;
let _initPromise: Promise<void> | null = null;

export function isSupabaseActive(): boolean {
  return backend === 'supabase';
}

export interface StorageAdapter {
  get<T>(key: string): T | null;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
  clear(): void;
}

const localStorageAdapter: StorageAdapter = {
  get<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch { return null; }
  },
  set<T>(key: string, value: T): void {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { logError('Storage', `Failed to save ${key}`, e); }
  },
  remove(key: string): void {
    try { localStorage.removeItem(key); } catch { }
  },
  clear(): void {
    try { localStorage.clear(); } catch { }
  },
};

// Supabase-backed storage adapter for the AI knowledge base tables
const supabaseTableMap: Record<string, string> = {
  ai_kb_indicator_performance: 'indicator_performance',
  ai_kb_calibration: 'confidence_history',
  ai_kb_regime_records: 'market_regimes',
  ai_kb_failure_patterns: 'ai_failure_patterns',
  ai_kb_indicator_weights: 'ai_weight_history',
  ai_kb_knowledge_snapshot: 'ai_knowledge',
  ai_kb_experience_records: 'resolved_predictions_archive',
  opencode_prediction_store: 'predictions',
  opencode_error_log: 'ai_decision_logs',
};

const supabaseAdapter: StorageAdapter = {
  get<T>(key: string): T | null {
    const table = supabaseTableMap[key];
    if (!table) return localStorageAdapter.get<T>(key);
    // For now fallback to localStorage for reads (migration not yet complete)
    return localStorageAdapter.get<T>(key);
  },
  set<T>(key: string, value: T): void {
    // Write to localStorage always, and try Supabase if available
    localStorageAdapter.set(key, value);
    const table = supabaseTableMap[key];
    if (!table || typeof window === 'undefined') return;
    try {
      const supabase = getSupabase();
      if (table === 'predictions' && Array.isArray(value)) {
        // Bulk upsert predictions
        const rows = value as Record<string, unknown>[];
        const toInsert = rows.map((row: Record<string, unknown>) => ({
          id: row.id as string,
          ticker: row.ticker as string,
          name: row.name as string,
          source: (row.source as string) || 'AI_QUANT',
          created_at: row.createdAt as number || Date.now(),
          prediction_type: row.predictionType as string || 'DAILY',
          direction: row.direction as string || 'NEUTRAL',
          bullish_prob: row.bullishProb as number || 50,
          bearish_prob: row.bearishProb as number || 50,
          confidence: row.confidence as number || 30,
          entry_price: row.entryPrice as number || 0,
          target_price: row.targetPrice as number || 0,
          stop_loss: row.stopLoss as number | null || null,
          expected_volatility: row.expectedVolatility as number || 30,
          market_condition: row.marketCondition as string || '',
          regime: row.regime as string || '',
          sentiment_score: row.sentimentScore as number || 50,
          reasoning: (row.reasoning as string[]) || [],
          daily_direction: row.dailyDirection as string || null,
          daily_confidence: row.dailyConfidence as number || null,
          weekly_direction: row.weeklyDirection as string || null,
          weekly_confidence: row.weeklyConfidence as number || null,
          signal_quality: row.signalQuality as string || null,
          target_date: row.targetDate as string || '',
          expiry_date: row.expiryDate as string || '',
          resolved: row.resolved as boolean || false,
          resolved_at: row.resolvedAt as number || null,
          actual_price: row.actualPrice as number || null,
          result: row.result as string || null,
          accuracy_percent: row.accuracyPercent as number || null,
          deviation_percent: row.deviationPercent as number || null,
          failure_analysis: row.failureAnalysis || null,
          self_analysis: row.selfAnalysis || null,
          strongest_indicators: (row.strongestIndicators as string[]) || [],
          conflicting_indicators: (row.conflictingIndicators as string[]) || [],
        }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (async () => { try { await (supabase as any).from('predictions').upsert(toInsert as any); } catch (e) { logError('Storage', 'Supabase predictions upsert failed', e); } })();
      } else if (table === 'ai_evolution_logs') {
        // Indicator weights snapshot
        const w = value as Record<string, unknown>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (async () => { try { await (supabase as any).from('ai_evolution_logs').insert({ weights: w.weights, default_weight: w.defaultWeight, total_samples: w.totalSamples, recorded_at: w.lastUpdated as number || Date.now() } as any); } catch (e) { logError('Storage', 'Supabase evolution log insert failed', e); } })();
      } else if (table === 'resolved_predictions_archive' && Array.isArray(value)) {
        // Bulk insert resolved prediction records
        const rows = value as Record<string, unknown>[];
        const toInsert = rows.map((row: Record<string, unknown>) => ({
          prediction_id: row.predictionId as string,
          ticker: row.ticker as string,
          direction: row.direction as string,
          result: row.result as string,
          accuracy_percent: row.accuracyPercent as number || null,
          deviation_percent: row.deviationPercent as number || null,
          confidence: row.confidence as number,
          regime: row.regime as string || '',
          day_of_week: row.dayOfWeek as number || 0,
          session_label: row.sessionLabel as string || '',
          rsi: row.rsi as number || 50,
          adx: row.adx as number || 20,
          macd_histogram: row.macdHistogram as number || 0,
          pct_change: row.pctChange as number || 0,
          entry_price: row.entryPrice as number || 0,
          actual_price: row.actualPrice as number || 0,
          created_at: row.createdAt as number || Date.now(),
          resolved_at: row.resolvedAt as number || Date.now(),
          archived_at: Date.now(),
        }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (async () => { try { await (supabase as any).from('resolved_predictions_archive').upsert(toInsert as any); } catch (e) { logError('Storage', 'Supabase archive upsert failed', e); } })();
      }
    } catch (e) { logError('Storage', 'Supabase sync failed', e); }
  },
  remove(key: string): void {
    localStorageAdapter.remove(key);
  },
  clear(): void {
    localStorageAdapter.clear();
  },
};

function getAdapter(): StorageAdapter {
  if (backend === 'supabase') return supabaseAdapter;
  return localStorageAdapter;
}

export const storage = getAdapter();

// === Migration from localStorage to Supabase ===
export async function initializeDatabase(): Promise<void> {
  if (_initialized) return;
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    if (backend !== 'supabase') {
      logInfo('Storage', 'Supabase not configured, using localStorage');
      _initialized = true;
      return;
    }
    logInfo('Storage', 'Initializing Supabase storage...');
    try {
      const supabase = getSupabase();
      // Verify connection
      const { error } = await supabase.from('ai_knowledge').select('id').limit(1);
      if (error) {
        if (error.code === '42P01' || (error.message && error.message.includes('Could not find the table'))) {
          logWarn('Storage', 'Tables not yet created. Run supabase-migration.sql in Supabase dashboard SQL editor.');
        } else {
          logWarn('Storage', 'Supabase not available, falling back to localStorage');
        }
      } else {
        logInfo('Storage', 'Supabase connected successfully');
      }
    } catch (e) {
      logError('Storage', 'Supabase initialization failed', e);
    }
    _initialized = true;
  })();
  return _initPromise;
}

export function syncPredictionStore(): void {
  try {
    const localData = localStorage.getItem('opencode_prediction_store');
    if (localData) {
      const parsed = JSON.parse(localData);
      logInfo('Sync', `Prediction store: ${parsed.length} records in localStorage`);
    }
  } catch { }
}

export function syncMLModels(): void {
  try {
    const localData = localStorage.getItem('opencode_ml_models');
    if (localData) {
      const models = JSON.parse(localData);
      logInfo('Sync', `ML models: ${Object.keys(models).length} cached`);
    }
  } catch { }
}

export interface DataExport {
  exportedAt: string;
  predictions: unknown[];
  mlModels: Record<string, unknown>;
  errorLog: unknown[];
  calibrationData: unknown[];
}

export function exportAllData(): DataExport {
  return {
    exportedAt: new Date().toISOString(),
    predictions: localStorageAdapter.get<unknown[]>('opencode_prediction_store') || [],
    mlModels: localStorageAdapter.get<Record<string, unknown>>('opencode_ml_models') || {},
    errorLog: localStorageAdapter.get<unknown[]>('opencode_error_log') || [],
    calibrationData: [],
  };
}

export function importAllData(data: DataExport): void {
  if (data.predictions?.length) {
    localStorageAdapter.set('opencode_prediction_store', data.predictions);
    logInfo('Sync', `Imported ${data.predictions.length} prediction records`);
  }
  if (data.mlModels && Object.keys(data.mlModels).length > 0) {
    localStorageAdapter.set('opencode_ml_models', data.mlModels);
    logInfo('Sync', `Imported ${Object.keys(data.mlModels).length} ML models`);
  }
}
