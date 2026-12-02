/**
 * FormulaDetailPage sub-components extracted
 */
import React, { useState, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { CheckCircle2, AlertTriangle, RefreshCw, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui'
import { useComplianceCheck } from '@/api/compliance'
import { explainabilityApi } from '@/api/explainability'
import { ExplainabilityReport } from '@/components/report/ExplainabilityReport'

  export const renderSynergyResult = (r: any, t: TFunction) => (
    <div className="space-y-[var(--space-apple-md)]">
      {r.overall_si !== null && r.overall_si !== undefined && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
          <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-accent-container)] border border-[var(--color-accent-border)] dark:border-[var(--color-accent)]">
            <p className="text-xs text-[var(--color-accent-text)] dark:text-[var(--color-accent-text)] mb-1">{t('pages.formula.analysisResults.synergy.overallSi')}</p>
            <p className="text-2xl font-bold text-[var(--color-accent-text)] dark:text-[var(--color-accent-text)]">{r.overall_si.toFixed(2)}</p>
          </div>
          <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20 border border-[var(--color-secondary-border)] dark:border-[var(--color-secondary)]">
            <p className="text-xs text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] mb-1">{t('pages.formula.analysisResults.synergy.pairCount')}</p>
            <p className="text-2xl font-bold text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">{r.pairs?.length ?? 0}</p>
          </div>
          <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-success-container)] border border-[var(--color-success-border)] dark:border-[var(--color-success)]">
            <p className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)] mb-1">{t('pages.formula.analysisResults.synergy.ingredientCount')}</p>
            <p className="text-2xl font-bold text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{r.ingredient_count ?? 0}</p>
          </div>
        </div>
      )}
      {r.pairs?.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t('pages.formula.analysisResults.synergy.pairDetails')}</p>
          {r.pairs.map((p: any, i: number) => (
            <div key={i} className="flex items-center justify-between p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50">
              <span className="text-sm font-medium">{p.pair}</span>
              <div className="flex items-center gap-[var(--space-apple-sm)]">
                {p.dominant_mechanism && (
                  <span className="text-xs text-[var(--text-muted)] max-w-[120px] truncate" title={p.dominant_mechanism}>
                    {p.dominant_mechanism.replace(/_/g, ' ')}
                  </span>
                )}
                {p.overall_si !== undefined && (
                  <span className={`text-sm font-semibold ${
                    p.overall_si > 0.7 ? 'text-[var(--color-success-text)]' : p.overall_si > 0.4 ? 'text-[var(--color-warning-text)]' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'
                  }`}>
                    SI: {p.overall_si.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  export const renderStabilityResult = (r: any, t: TFunction) => (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
        <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-success-container)] border border-[var(--color-success-border)] dark:border-[var(--color-success)]">
          <p className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)] mb-1">{t('pages.formula.analysisResults.stability.shelfLife')}</p>
          <p className="text-2xl font-bold text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{r.predicted_shelf_life_months?.toFixed(0) ?? '—'} {t('pages.formula.analysisResults.stability.months')}</p>
        </div>
        <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-accent-container)] border border-[var(--color-accent-border)] dark:border-[var(--color-accent)]">
          <p className="text-xs text-[var(--color-accent-text)] dark:text-[var(--color-accent-text)] mb-1">{t('pages.formula.analysisResults.stability.stabilityScore')}</p>
          <p className="text-2xl font-bold text-[var(--color-accent-text)] dark:text-[var(--color-accent-text)]">{r.stability_score?.toFixed(1) ?? '—'}/100</p>
        </div>
      </div>
      {r.risk_factors?.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)] mb-2">{t('pages.formula.analysisResults.stability.riskFactors', { count: r.risk_factors.length })}</p>
          {r.risk_factors.map((f: any, i: number) => (
            <div key={i} className="flex items-start gap-2 p-2 rounded bg-[var(--color-warning-container)] mb-1">
              <AlertTriangle size={14} className="text-[var(--color-warning-text)] mt-0.5 shrink-0" />
              <span className="text-sm text-[var(--text-primary)]">{f.description || f.factor}</span>
            </div>
          ))}
        </div>
      )}
      {r.storage_recommendations?.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)] mb-2">{t('pages.formula.analysisResults.stability.storageRecommendations')}</p>
          {r.storage_recommendations.map((s: string, i: number) => (
            <p key={i} className="text-sm text-[var(--text-secondary)] ml-4">• {s}</p>
          ))}
        </div>
      )}
    </div>
  );

  export const renderTasteResult = (r: any, t: TFunction) => {
    const tp = r.taste_profile || {};
    return (
      <div className="space-y-[var(--space-apple-md)]">
        <div className="grid grid-cols-5 gap-2">
          {(['bitter', 'sweet', 'umami', 'astringent', 'sour'] as const).map((key) => {
            const labelKeys: Record<string, string> = { bitter: 'formula.analysisResults.taste.bitter', sweet: 'formula.analysisResults.taste.sweet', umami: 'formula.analysisResults.taste.umami', astringent: 'formula.analysisResults.taste.astringent', sour: 'formula.analysisResults.taste.sour' };
            const colors: Record<string, string> = { bitter: 'bg-danger-400', sweet: 'bg-danger-400', umami: 'bg-[var(--color-warning)]', astringent: 'bg-[var(--color-accent)]', sour: 'bg-[var(--color-success)]' };
            const val = tp[key] ?? 0;
            return (
              <div key={key} className="text-center">
                <div className={`h-16 rounded-[var(--radius-Apple-sm)] ${colors[key]} opacity-70`} style={{ height: `${Math.max(8, val * 64)}px`, marginTop: 'auto' }} />
                <p className="text-xs font-medium mt-1 text-[var(--text-primary)]">{t(labelKeys[key])}</p>
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{val.toFixed(2)}</p>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
          <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-success-container)]">
            <p className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{t('pages.formula.analysisResults.taste.balance')}</p>
            <p className="text-xl font-bold text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{r.balance_score?.toFixed(2) ?? '—'}</p>
          </div>
          <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20">
            <p className="text-xs text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">{t('pages.formula.analysisResults.taste.acceptability')}</p>
            <p className="text-xl font-bold text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">{r.acceptability?.toFixed(2) ?? '—'}</p>
          </div>
        </div>
        {r.optimization_suggestions?.length > 0 && (
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)] mb-2">{t('pages.formula.analysisResults.taste.optimizationSuggestions')}</p>
            {r.optimization_suggestions.slice(0, 3).map((s: any, i: number) => (
              <p key={i} className="text-sm text-[var(--text-secondary)]">• {s.description || s.action}</p>
            ))}
          </div>
        )}
      </div>
    );
  };

  export const renderEffectResult = (r: any, t: TFunction) => {
    // Tailwind JIT: 动态拼接 `bg-${color}-50` 等运行时类 JIT 扫描不到 → 颜色全部失效。
    // 改为静态完整类名映射，4 个 color 的 bg/border/text 全部写死，确保 JIT 能扫到。
    const effectColorClasses: Record<string, string> = {
      violet: 'bg-violet-50 dark:bg-violet-900/20 border-violet-200 dark:border-violet-800 text-violet-600 dark:text-violet-400 text-violet-700 dark:text-violet-300',
      blue: 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 text-blue-700 dark:text-blue-300',
      emerald: 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 text-emerald-700 dark:text-emerald-300',
      amber: 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 text-amber-700 dark:text-amber-300',
    };
    return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[var(--space-apple-sm)]">
        {[
          { label: 'Tmax (h)', value: r.peak_time?.toFixed(1) ?? '—', color: 'violet' },
          { label: 'Cmax (μg/mL)', value: r.peak_concentration?.toFixed(2) ?? '—', color: 'blue' },
          { label: 'Emax', value: r.max_effect?.toFixed(3) ?? '—', color: 'emerald' },
          { label: t('pages.formula.analysisResults.effect.effectDuration'), value: r.effect_duration?.toFixed(1) ?? '—', color: 'amber' },
        ].map((m) => (
          <div key={m.label} className={`p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] border ${effectColorClasses[m.color]}`}>
            <p className={`text-xs mb-1 ${effectColorClasses[m.color]}`}>{m.label}</p>
            <p className={`text-lg font-bold ${effectColorClasses[m.color]}`}>{m.value}</p>
          </div>
        ))}
      </div>
      {r.optimal_window?.length === 2 && (
        <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-success-container)] border border-[var(--color-success-border)] dark:border-[var(--color-success)]">
          <p className="text-sm font-medium text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{t('pages.formula.analysisResults.effect.optimalWindow')}</p>
          <p className="text-2xl font-bold text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">
            {r.optimal_window[0]?.toFixed(1)} ~ {r.optimal_window[1]?.toFixed(1)} {t('pages.formula.analysisResults.effect.hours')}
          </p>
        </div>
      )}
      <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50">
        <p className="text-sm text-[var(--text-secondary)]">{t('pages.formula.analysisResults.effect.auc')}: <span className="font-semibold text-neutral-800 dark:text-[var(--text-primary)]">{r.auc?.toFixed(2) ?? '—'}</span></p>
      </div>
    </div>
    );
  };

  export const renderCompatResult = (r: any, t: TFunction) => (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
        <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-success-container)] border border-[var(--color-success-border)] dark:border-[var(--color-success)]">
          <p className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)] mb-1">{t('pages.formula.analysisResults.compat.score')}</p>
          <p className="text-2xl font-bold text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{r.overall_score?.toFixed(0) ?? '—'}/100</p>
        </div>
        <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20 border border-[var(--color-secondary-border)] dark:border-[var(--color-secondary)]">
          <p className="text-xs text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] mb-1">{t('pages.formula.analysisResults.compat.passedChecks')}</p>
          <p className="text-2xl font-bold text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">{r.passed_checks ?? 0}/{r.total_checks ?? 0}</p>
        </div>
        <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-danger-50 dark:bg-danger-300/20 border border-danger-200 dark:border-danger-800">
          <p className="text-xs text-danger-600 dark:text-danger-700 mb-1">{t('pages.formula.analysisResults.compat.issueCount')}</p>
          <p className="text-2xl font-bold text-danger-700 dark:text-danger-700">{t('pages.formula.analysisResults.compat.errorsWarnings', { errors: r.error_count ?? 0, warnings: r.warning_count ?? 0 })}</p>
        </div>
      </div>
      {r.issues?.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t('pages.formula.analysisResults.compat.issues', { count: r.issues.length })}</p>
          {r.issues.slice(0, 5).map((issue: any, i: number) => (
            <div key={i} className={`p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] border ${
              issue.level === 'ERROR' ? 'bg-danger-50 dark:bg-danger-300/20 border-danger-200 dark:border-danger-800' :
              issue.level === 'WARNING' ? 'bg-[var(--color-warning-container)] border-[var(--color-warning-border)] dark:border-[var(--color-warning)]' :
              'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20 border-[var(--color-secondary-border)] dark:border-[var(--color-secondary)]'
            }`}>
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm font-medium ${
                  issue.level === 'ERROR' ? 'text-danger-700 dark:text-danger-700' :
                  issue.level === 'WARNING' ? 'text-[var(--color-warning-text)]' :
                  'text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]'
                }`}>{issue.category || issue.level}</p>
                <span className={`text-xs px-2 py-0.5 rounded-[var(--radius-pill)] ${
                  issue.level === 'ERROR' ? 'bg-danger-200 dark:bg-danger-800 text-danger-800 dark:text-danger-200' :
                  issue.level === 'WARNING' ? 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)] text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]' :
                  'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)] text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]'
                }`}>{issue.level}</span>
              </div>
              <p className="text-sm text-[var(--text-secondary)] mt-1">{issue.description}</p>
              {issue.suggestion && <p className="text-xs text-[var(--text-muted)] mt-1">💡 {issue.suggestion}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  export const renderSafetyResult = (r: any, t: TFunction) => (
    <div className="space-y-[var(--space-apple-md)]">
      <div className={`p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] border ${
        r.is_safe
          ? 'bg-[var(--color-success-container)] border-[var(--color-success-border)] dark:border-[var(--color-success)]'
          : 'bg-danger-50 dark:bg-danger-300/20 border-danger-200 dark:border-danger-800'
      }`}>
        <div className="flex items-center gap-[var(--space-apple-sm)]">
          {r.is_safe
            ? <CheckCircle2 size={24} className="text-[var(--color-success-text)]" />
            : <AlertTriangle size={24} className="text-danger-500" />
          }
          <div>
            <p className={`text-lg font-bold ${r.is_safe ? 'text-[var(--color-success-text)] dark:text-[var(--color-success-text)]' : 'text-danger-700 dark:text-danger-700'}`}>
              {r.is_safe ? t('pages.formula.analysisResults.safety.safe') : t('pages.formula.analysisResults.safety.unsafe')}
            </p>
            <p className="text-sm text-[var(--text-secondary)]">
              {t('pages.formula.analysisResults.safety.riskScore', { score: r.overall_risk_score?.toFixed(1) ?? '—' })}
              {r.blocked_by_critical && <span className="ml-2 text-danger-600 font-medium">{t('pages.formula.analysisResults.safety.blockedByCritical')}</span>}
            </p>
          </div>
        </div>
      </div>
      {r.alerts?.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t('pages.formula.analysisResults.safety.alerts', { count: r.alerts.length })}</p>
          {r.alerts.map((a: any, i: number) => (
            <div key={i} className={`p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] border ${
              a.level === 'CRITICAL' ? 'bg-danger-50 dark:bg-danger-300/20 border-danger-200 dark:border-danger-800' :
              a.level === 'WARNING' ? 'bg-[var(--color-warning-container)] border-[var(--color-warning-border)] dark:border-[var(--color-warning)]' :
              'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20 border-[var(--color-secondary-border)] dark:border-[var(--color-secondary)]'
            }`}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium">{a.ingredient || t('pages.formula.analysisResults.safety.unknownIngredient')}</span>
                <span className={`text-xs px-2 py-0.5 rounded-[var(--radius-pill)] ${
                  a.level === 'CRITICAL' ? 'bg-danger-200 dark:bg-danger-800 text-danger-800 dark:text-danger-200' :
                  a.level === 'WARNING' ? 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)] text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]' :
                  'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)] text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]'
                }`}>{a.level}</span>
              </div>
              <p className="text-sm text-[var(--text-secondary)] mt-1">{a.message}</p>
              {a.recommendation && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">💡 {a.recommendation}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );


export function ComplianceCheckSection({
  ingredients,
}: {
  ingredients: Array<{ name: string; dosage_mg: number }>;
  targetEffects: string[];
}) {
  const { result, loading, check } = useComplianceCheck(ingredients, 'adults');
  const { t } = useTranslation();

  useEffect(() => {
    check();
  }, [ingredients, check]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
        <span className="inline-block w-2 h-2 rounded-[var(--radius-pill)] bg-[var(--color-accent-container)] animate-pulse" />
        {t('pages.formula.analysisResults.compliance.checking')}
      </div>
    );
  }

  if (!result) return null;

  const cfg =
    result.status === 'compliant'
      ? 'text-[var(--color-success-text)] bg-[var(--color-success-container)] border-[var(--color-success-border)] dark:border-[var(--color-success)]'
      : result.status === 'warning'
      ? 'text-[var(--color-warning-text)] bg-[var(--color-warning-container)] border-[var(--color-warning-border)] dark:border-[var(--color-warning)]'
      : 'text-[var(--color-error-text)] bg-[var(--color-error-container)] border-[var(--color-error-border)] dark:border-[var(--color-error)]';

  return (
    <div className={`rounded-[var(--radius-Apple-md)] border p-[var(--space-apple-md)] ${cfg}`}>
      <div className="flex items-center gap-[var(--space-apple-sm)]">
        <span className="text-2xl font-bold">{result.score}</span>
        <div className="flex-1">
          <div className="font-semibold">{t('pages.formula.analysisResults.compliance.score')}</div>
          <div className="text-sm opacity-75">
            {result.violations.length > 0
              ? t('pages.formula.analysisResults.compliance.violations', { count: result.violations.length })
              : t('pages.formula.analysisResults.compliance.compliant')}
          </div>
        </div>
        {result.violations.length > 0 && (
          <div className="text-sm opacity-75">
            {result.violations[0].message}
          </div>
        )}
        {result.suggestions.length > 0 && (
          <div className="text-xs opacity-60 mt-1">💡 {result.suggestions[0]}</div>
        )}
      </div>
    </div>
  );
}

// ── 子组件：可解释性报告区块 ──────────────────────────────
export function ExplainabilityReportSection({
  formulaName,
  ingredients,
  targetEffects,
}: {
  formulaName: string;
  ingredients: Array<{ name: string; dosage_mg: number }>;
  targetEffects: string[];
}) {
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  const generateReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await explainabilityApi.analyze({
        formula_name: formulaName,
        ingredients: ingredients.map((i) => ({
          name: i.name,
          dosage_mg: i.dosage_mg,
        })),
        target_effects: targetEffects,
      });
      if (resp.success && resp.data) {
        setResult(resp.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('pages.formula.analysisResults.explainability.generateFailed'));
    } finally {
      setLoading(false);
    }
  }, [formulaName, ingredients, targetEffects, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-[var(--text-primary)]">
          {t('pages.formula.analysisResults.explainability.title')}
        </h3>
        <Button
          variant="secondary"
          size="sm"
          onClick={generateReport}
          loading={loading}
        >
          {loading ? t('pages.formula.analysisResults.explainability.generating') : t('pages.formula.analysisResults.explainability.generateReport')}
        </Button>
      </div>

      {error && (
        <div className="p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-md)] bg-[var(--color-error-container)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)]">
          {error}
        </div>
      )}

      {result && (
        <ExplainabilityReport result={result} />
      )}

      {!result && !loading && (
        <div className="p-[var(--space-apple-lg)] rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] text-center text-sm text-[var(--text-muted)]">
          {t('pages.formula.analysisResults.explainability.hint')}
        </div>
      )}
    </div>
  );
}

// ── 深度分析卡片组件 ──
export function AnalysisCard({
  title,
  icon,
  result,
  loading,
  onRun,
  children,
}: {
  title: string
  icon: React.ReactNode
  result: any
  loading: boolean
  onRun: () => void
  children?: React.ReactNode
}) {
  const [expanded, setExpanded] = useState(!!result)
  const { t } = useTranslation()
  if (!expanded && !result) return null
  return (
    <div className="rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between p-[var(--space-apple-md)] bg-[var(--bg-tertiary)]/50 hover:bg-[var(--bg-secondary)] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-[var(--color-accent-text)]">{icon}</span>
          <span className="font-medium text-[var(--text-primary)] text-sm">{title}</span>
          {result && <span className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)] bg-[var(--color-success-container)] dark:bg-[var(--color-success-container)]/25 px-2 py-0.5 rounded-[var(--radius-pill)]">{t('pages.formula.analysisResults.card.done')}</span>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={<RefreshCw size={12} />} onClick={(e) => { e.stopPropagation(); onRun() }} disabled={loading}>
            {t('pages.formula.analysisResults.card.rerun')}
          </Button>
          <ChevronDown size={14} className={`text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {expanded && (
        <div className="p-[var(--space-apple-md)] border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
          {loading && !result ? (
            <div className="flex items-center gap-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              <RefreshCw size={14} className="animate-spin" /> {t('pages.formula.analysisResults.card.analyzing')}
            </div>
          ) : (
            children
          )}
        </div>
      )}
    </div>
  )
}
