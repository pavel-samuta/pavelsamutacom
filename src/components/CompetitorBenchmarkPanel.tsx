import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Gauge,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CompetitorAuditResult,
  PageAuditResult,
  PageSection,
} from '../types/audit.ts';
import { computeSiteBenchmarkBaseline } from '../utils/auditAnalytics.ts';

interface CompetitorBenchmarkPanelProps {
  pages: PageAuditResult[];
}

type BaselineScope = 'all' | 'services' | 'articles';
type ChartMode = 'lighthouse' | 'content' | 'density' | 'speed';

const STORAGE_KEY = 'pavelsamuta_competitor_bench_v1';

const SERIES_COLORS = [
  '#2563EB', // pavelsamuta.com (blue-600)
  '#0F172A', // Competitor 1 (slate-900)
  '#059669', // Competitor 2 (emerald-600)
  '#D97706', // Competitor 3 (amber-600)
];

function scoreTone(score: number): string {
  if (score >= 85) return 'text-emerald-700 font-semibold';
  if (score >= 60) return 'text-amber-700 font-semibold';
  return 'text-red-600 font-semibold';
}

function scoreBarColor(score: number): string {
  if (score >= 85) return 'bg-emerald-600';
  if (score >= 60) return 'bg-amber-500';
  return 'bg-red-600';
}

function clsLabel(risk: 'low' | 'medium' | 'high'): {
  text: string;
  tone: string;
} {
  if (risk === 'low') return { text: 'Низкий', tone: 'text-emerald-700' };
  if (risk === 'medium') return { text: 'Умеренный', tone: 'text-amber-700' };
  return { text: 'Высокий', tone: 'text-red-600' };
}

function loadSavedBenchmark(): {
  urls: string[];
  results: CompetitorAuditResult[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { urls: ['', ''], results: [] };
    const parsed = JSON.parse(raw);
    const urls =
      Array.isArray(parsed.urls) && parsed.urls.length > 0
        ? parsed.urls.slice(0, 3).map((u: unknown) => String(u ?? ''))
        : ['', ''];
    const results = Array.isArray(parsed.results)
      ? (parsed.results as CompetitorAuditResult[])
      : [];
    return { urls, results };
  } catch {
    return { urls: ['', ''], results: [] };
  }
}

export function CompetitorBenchmarkPanel({
  pages,
}: CompetitorBenchmarkPanelProps) {
  const initial = useMemo(() => loadSavedBenchmark(), []);
  const [urlInputs, setUrlInputs] = useState<string[]>(initial.urls);
  const [competitors, setCompetitors] = useState<CompetitorAuditResult[]>(
    initial.results,
  );
  const [baselineScope, setBaselineScope] = useState<BaselineScope>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('lighthouse');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ urls: urlInputs, results: competitors }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [urlInputs, competitors]);

  const baseline = useMemo(
    () =>
      computeSiteBenchmarkBaseline(
        pages,
        baselineScope === 'all' ? 'all' : (baselineScope as PageSection),
      ),
    [pages, baselineScope],
  );

  const validDoneCompetitors = useMemo(
    () => competitors.filter((c) => c.status === 'done'),
    [competitors],
  );

  const competitorAverages = useMemo(() => {
    const len = validDoneCompetitors.length;
    if (len === 0) return null;
    const avgWords = Math.round(
      validDoneCompetitors.reduce((s, c) => s + c.wordCount, 0) / len,
    );
    const avgDensity =
      Math.round(
        (validDoneCompetitors.reduce((s, c) => s + c.avgTopKeywordDensityPct, 0) /
          len) *
          100,
      ) / 100;
    const avgPerf = Math.round(
      validDoneCompetitors.reduce(
        (s, c) => s + c.lighthouse.performanceScore,
        0,
      ) / len,
    );
    const avgSeo = Math.round(
      validDoneCompetitors.reduce((s, c) => s + c.lighthouse.seoScore, 0) / len,
    );
    const avgLcp = Math.round(
      validDoneCompetitors.reduce(
        (s, c) => s + c.lighthouse.estimatedLcpMs,
        0,
      ) / len,
    );
    const avgTtfb = Math.round(
      validDoneCompetitors.reduce(
        (s, c) => s + c.lighthouse.responseTimeMs,
        0,
      ) / len,
    );
    return {
      avgWords,
      avgDensity,
      avgPerf,
      avgSeo,
      avgLcp,
      avgTtfb,
    };
  }, [validDoneCompetitors]);

  // Union of top keywords across pavelsamuta.com and scanned competitors
  const sharedKeywordRows = useMemo(() => {
    if (validDoneCompetitors.length === 0) return [];
    const stemMeta = new Map<
      string,
      { keyword: string; totalWeight: number }
    >();

    for (const kw of baseline.topKeywords.slice(0, 5)) {
      stemMeta.set(kw.stem, {
        keyword: kw.keyword,
        totalWeight: kw.densityPct + 1,
      });
    }
    for (const comp of validDoneCompetitors) {
      for (const kw of comp.topKeywords.slice(0, 4)) {
        const existing = stemMeta.get(kw.stem);
        if (existing) {
          existing.totalWeight += kw.densityPct;
        } else {
          stemMeta.set(kw.stem, {
            keyword: kw.keyword,
            totalWeight: kw.densityPct,
          });
        }
      }
    }

    return Array.from(stemMeta.entries())
      .sort((a, b) => b[1].totalWeight - a[1].totalWeight)
      .slice(0, 10)
      .map(([stem, meta]) => {
        const siteDensity = baseline.stemDensityMap.get(stem) ?? 0;
        const compDensities = validDoneCompetitors.map(
          (c) => c.topKeywords.find((k) => k.stem === stem)?.densityPct ?? 0,
        );
        return {
          stem,
          keyword: meta.keyword,
          siteDensity,
          compDensities,
        };
      });
  }, [baseline, validDoneCompetitors]);

  const recommendations = useMemo(() => {
    if (!competitorAverages || baseline.pagesCount === 0) return [];
    const items: Array<{
      id: string;
      status: 'advantage' | 'gap';
      title: string;
      detail: string;
    }> = [];

    const wordDiff = baseline.avgWordCount - competitorAverages.avgWords;
    if (wordDiff < -150) {
      items.push({
        id: 'word-gap',
        status: 'gap',
        title: `Увеличить глубину контента (отставание на ${Math.abs(wordDiff)} сл.)`,
        detail: `У конкурентов в среднем ${competitorAverages.avgWords} слов на странице против ${baseline.avgWordCount} слов на pavelsamuta.com. Дополните разделы техническими спецификациями, кейсами и таблицами допусков/ГОСТ.`,
      });
    } else if (wordDiff > 100) {
      items.push({
        id: 'word-lead',
        status: 'advantage',
        title: `Преимущество по текстовой глубине (+${wordDiff} сл.)`,
        detail: `Страницы pavelsamuta.com в среднем подробнее выбранных конкурентов (${baseline.avgWordCount} против ${competitorAverages.avgWords} слов).`,
      });
    }

    const perfDiff =
      baseline.lighthouse.performanceScore - competitorAverages.avgPerf;
    if (perfDiff < -5) {
      items.push({
        id: 'perf-gap',
        status: 'gap',
        title: `Ускорить рендеринг и TTFB (Performance ${baseline.lighthouse.performanceScore} vs ${competitorAverages.avgPerf})`,
        detail: `Средний отклик сервера составляет ${baseline.lighthouse.responseTimeMs} мс против ${competitorAverages.avgTtfb} мс у конкурентов. Оптимизируйте вес изображений в каталоге Nethouse и отключите лишние внешние виджеты.`,
      });
    } else {
      items.push({
        id: 'perf-lead',
        status: 'advantage',
        title: `Высокий индекс производительности (${baseline.lighthouse.performanceScore}/100)`,
        detail: `По оценке скорости отклика и легковесности HTML ваш сайт не уступает или опережает конкурентов (${competitorAverages.avgPerf}/100).`,
      });
    }

    const densityDiff =
      baseline.avgTopKeywordDensityPct - competitorAverages.avgDensity;
    if (baseline.avgTopKeywordDensityPct > 3.5) {
      items.push({
        id: 'density-high',
        status: 'gap',
        title: `Снизить плотность повторов ключевых слов (${baseline.avgTopKeywordDensityPct}%)`,
        detail:
          'Средняя плотность топ-ключей превышает 3.5%, что повышает риск переспама. Разбавьте повторы синонимами и терминами LSI.',
      });
    } else if (densityDiff < -0.6) {
      items.push({
        id: 'density-low',
        status: 'gap',
        title: `Усилить релевантную терминологию (${baseline.avgTopKeywordDensityPct}% vs ${competitorAverages.avgDensity}%)`,
        detail:
          'Конкуренты плотнее используют целевые ключевые слова в заголовках и основном тексте. Проверьте матрицу плотности ниже и точечно добавьте недостающие ключи в H2 и первые абзацы.',
      });
    }

    const competitorsWithSchema = validDoneCompetitors.filter(
      (c) => c.schemaTypes.length > 0,
    ).length;
    if (competitorsWithSchema > 0 && baseline.schemaCoveragePct < 50) {
      items.push({
        id: 'schema-gap',
        status: 'gap',
        title: `Расширить микроразметку Schema.org (покрытие ${baseline.schemaCoveragePct}%)`,
        detail: `${competitorsWithSchema} из ${validDoneCompetitors.length} конкурентов уже используют JSON-LD разметку. В Nethouse добавьте разметку Service/Article/FAQPage через «Виджеты и приложения / HTML-код».`,
      });
    }

    return items;
  }, [baseline, competitorAverages, validDoneCompetitors]);

  const handleUrlChange = (idx: number, val: string) => {
    setUrlInputs((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleAddUrlSlot = () => {
    if (urlInputs.length < 3) {
      setUrlInputs((prev) => [...prev, '']);
    }
  };

  const handleRemoveUrlSlot = (idx: number) => {
    if (urlInputs.length <= 1) {
      setUrlInputs(['']);
      return;
    }
    setUrlInputs((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRunBenchmark = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = Array.from(
      new Set(urlInputs.map((u) => u.trim()).filter(Boolean)),
    ).slice(0, 3);

    if (cleaned.length === 0) {
      setErrorMessage('Введите хотя бы один URL страницы или сайта конкурента.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/audit/competitor-benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: cleaned }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось выполнить сравнение с конкурентами.');
      }
      setCompetitors(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Ошибка соединения при анализе конкурентов.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearResults = () => {
    setCompetitors([]);
    setErrorMessage(null);
  };

  const entitiesForChart = useMemo(() => {
    const baseEntity = {
      id: 'baseline',
      label:
        baselineScope === 'all'
          ? 'pavelsamuta.com'
          : baselineScope === 'services'
            ? 'pavelsamuta.com (Услуги)'
            : 'pavelsamuta.com (Статьи)',
      color: SERIES_COLORS[0],
      wordCount: baseline.avgWordCount,
      density: baseline.avgTopKeywordDensityPct,
      performance: baseline.lighthouse.performanceScore,
      seo: baseline.lighthouse.seoScore,
      accessibility: baseline.lighthouse.accessibilityScore,
      bestPractices: baseline.lighthouse.bestPracticesScore,
      ttfb: baseline.lighthouse.responseTimeMs,
      lcp: baseline.lighthouse.estimatedLcpMs,
    };

    const compEntities = validDoneCompetitors.map((c, idx) => ({
      id: c.url,
      label: c.path !== '/' ? `${c.domain}${c.path.slice(0, 18)}` : c.domain,
      color: SERIES_COLORS[idx + 1] ?? '#475569',
      wordCount: c.wordCount,
      density: c.avgTopKeywordDensityPct,
      performance: c.lighthouse.performanceScore,
      seo: c.lighthouse.seoScore,
      accessibility: c.lighthouse.accessibilityScore,
      bestPractices: c.lighthouse.bestPracticesScore,
      ttfb: c.lighthouse.responseTimeMs,
      lcp: c.lighthouse.estimatedLcpMs,
    }));

    return [baseEntity, ...compEntities];
  }, [baseline, baselineScope, validDoneCompetitors]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-md bg-blue-50 text-blue-700 shrink-0 mt-0.5">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Сравнение с конкурентами (Benchmarking)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Укажите до 3 URL конкурентов для живого сравнения объема текста, плотности ключевых слов и Lighthouse-метрик производительности с вашим сайтом
            </p>
          </div>
        </div>

        {/* Baseline Scope Selector */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start lg:self-auto shrink-0">
          {(
            [
              { id: 'all', label: 'Весь сайт' },
              { id: 'services', label: 'Услуги' },
              { id: 'articles', label: 'Статьи' },
            ] as const
          ).map((scope) => (
            <button
              key={scope.id}
              type="button"
              onClick={() => setBaselineScope(scope.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                baselineScope === scope.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {scope.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* URL Input Form */}
        <form onSubmit={handleRunBenchmark} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {urlInputs.map((val, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => handleUrlChange(idx, e.target.value)}
                    placeholder={`URL конкурента ${idx + 1} (https://...)`}
                    aria-label={`URL конкурента ${idx + 1}`}
                    className="w-full pl-8 pr-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                </div>
                {(urlInputs.length > 1 || val.length > 0) && (
                  <button
                    type="button"
                    onClick={() => handleRemoveUrlSlot(idx)}
                    title="Удалить поле URL"
                    aria-label="Удалить поле URL"
                    className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-md transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {urlInputs.length < 3 && (
                <button
                  type="button"
                  onClick={handleAddUrlSlot}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить URL ({urlInputs.length}/3)
                </button>
              )}
              {competitors.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearResults}
                  className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Очистить результаты
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              {baseline.pagesCount === 0 && (
                <span className="text-xs text-amber-700">
                  Для точного сравнения дождитесь сканирования страниц вашего сайта
                </span>
              )}
              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Анализ конкурентов...
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    Сравнить с конкурентами
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {errorMessage && (
          <div className="p-3 border border-red-200 bg-red-50 text-xs text-red-700 rounded-md flex items-center justify-between gap-3">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Скрыть
            </button>
          </div>
        )}

        {/* Per-competitor fetch errors */}
        {competitors.some((c) => c.status === 'error') && (
          <div className="space-y-2">
            {competitors
              .filter((c) => c.status === 'error')
              .map((c) => (
                <div
                  key={c.url}
                  className="p-3 border border-amber-200 bg-amber-50 text-xs text-amber-800 rounded-md flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong className="font-mono">{c.url}</strong>:{' '}
                    {c.errorMessage || 'Не удалось проанализировать страницу.'}
                  </span>
                </div>
              ))}
          </div>
        )}

        {/* Comparison Body */}
        {validDoneCompetitors.length > 0 && competitorAverages && (
          <div className="space-y-6 pt-2 border-t border-slate-200">
            {/* 4-column Delta Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
                <div className="text-xs text-slate-500">
                  Средний объем контента
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                    {baseline.avgWordCount} сл.
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    конкуренты: {competitorAverages.avgWords} сл.
                  </span>
                </div>
                <div
                  className={`mt-1 text-[11px] font-mono tabular-nums ${
                    baseline.avgWordCount >= competitorAverages.avgWords
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {baseline.avgWordCount >= competitorAverages.avgWords
                    ? `+${baseline.avgWordCount - competitorAverages.avgWords} сл. к конкурентам`
                    : `${baseline.avgWordCount - competitorAverages.avgWords} сл. к конкурентам`}
                </div>
              </div>

              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
                <div className="text-xs text-slate-500">
                  Ср. плотность топ-ключей
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                    {baseline.avgTopKeywordDensityPct.toFixed(2)}%
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    конкуренты: {competitorAverages.avgDensity.toFixed(2)}%
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Оптимум B2B-страниц: 1.0%–3.0%
                </div>
              </div>

              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
                <div className="text-xs text-slate-500">
                  Lighthouse Performance
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span
                    className={`text-lg font-bold font-mono tabular-nums ${scoreTone(
                      baseline.lighthouse.performanceScore,
                    )}`}
                  >
                    {baseline.lighthouse.performanceScore} / 100
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    конкуренты: {competitorAverages.avgPerf}
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                  Оценка LCP: {baseline.lighthouse.estimatedLcpMs} мс vs{' '}
                  {competitorAverages.avgLcp} мс
                </div>
              </div>

              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
                <div className="text-xs text-slate-500">Lighthouse SEO</div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span
                    className={`text-lg font-bold font-mono tabular-nums ${scoreTone(
                      baseline.lighthouse.seoScore,
                    )}`}
                  >
                    {baseline.lighthouse.seoScore} / 100
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    конкуренты: {competitorAverages.avgSeo}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Title, Desc, H1, Canonical, Schema, Alt
                </div>
              </div>
            </div>

            {/* Interactive Bar Visualization */}
            <div className="border border-slate-200 rounded-md p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-slate-600" />
                  <span className="text-sm font-semibold text-slate-900">
                    Визуальное сравнение метрик
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
                  {(
                    [
                      { id: 'lighthouse', label: 'Lighthouse (0–100)' },
                      { id: 'content', label: 'Объем текста' },
                      { id: 'density', label: 'Плотность ключей' },
                      { id: 'speed', label: 'TTFB и LCP (мс)' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setChartMode(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                        chartMode === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                {entitiesForChart.map((ent) => (
                  <div key={ent.id} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: ent.color }}
                    />
                    <span className="font-mono text-slate-800">{ent.label}</span>
                  </div>
                ))}
              </div>

              {/* Chart content */}
              {chartMode === 'lighthouse' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(
                    [
                      { key: 'performance', label: 'Performance (Скорость)' },
                      { key: 'seo', label: 'SEO-оптимизация' },
                      { key: 'accessibility', label: 'Accessibility (Доступность)' },
                      { key: 'bestPractices', label: 'Best Practices (Стандарты)' },
                    ] as const
                  ).map((metric) => (
                    <div
                      key={metric.key}
                      className="space-y-2 p-3 bg-slate-50/70 rounded border border-slate-200/80"
                    >
                      <div className="text-xs font-semibold text-slate-800">
                        {metric.label}
                      </div>
                      <div className="space-y-1.5">
                        {entitiesForChart.map((ent) => {
                          const val = ent[metric.key];
                          return (
                            <div
                              key={ent.id}
                              className="flex items-center gap-2 text-xs"
                            >
                              <span className="w-32 truncate font-mono text-slate-600 shrink-0">
                                {ent.label}
                              </span>
                              <div className="flex-1 h-2 bg-slate-200 rounded-xs overflow-hidden">
                                <div
                                  className="h-full transition-all duration-300"
                                  style={{
                                    width: `${Math.max(4, Math.min(100, val))}%`,
                                    backgroundColor: ent.color,
                                  }}
                                />
                              </div>
                              <span className="w-9 text-right font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                {val}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {chartMode === 'content' && (
                <div className="space-y-2.5">
                  {(() => {
                    const maxWords = Math.max(
                      ...entitiesForChart.map((e) => e.wordCount),
                      100,
                    );
                    return entitiesForChart.map((ent) => (
                      <div
                        key={ent.id}
                        className="flex items-center gap-3 text-xs"
                      >
                        <span className="w-40 truncate font-mono text-slate-700 shrink-0">
                          {ent.label}
                        </span>
                        <div className="flex-1 h-3.5 bg-slate-100 rounded-xs overflow-hidden border border-slate-200/70">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${Math.max(
                                3,
                                Math.round((ent.wordCount / maxWords) * 100),
                              )}%`,
                              backgroundColor: ent.color,
                            }}
                          />
                        </div>
                        <span className="w-20 text-right font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                          {ent.wordCount} сл.
                        </span>
                      </div>
                    ));
                  })()}
                </div>
              )}

              {chartMode === 'density' && (
                <div className="space-y-2.5">
                  {(() => {
                    const maxDens = Math.max(
                      ...entitiesForChart.map((e) => e.density),
                      3.5,
                    );
                    return entitiesForChart.map((ent) => (
                      <div
                        key={ent.id}
                        className="flex items-center gap-3 text-xs"
                      >
                        <span className="w-40 truncate font-mono text-slate-700 shrink-0">
                          {ent.label}
                        </span>
                        <div className="flex-1 h-3.5 bg-slate-100 rounded-xs overflow-hidden border border-slate-200/70">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${Math.max(
                                3,
                                Math.round((ent.density / maxDens) * 100),
                              )}%`,
                              backgroundColor: ent.color,
                            }}
                          />
                        </div>
                        <span className="w-16 text-right font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                          {ent.density.toFixed(2)}%
                        </span>
                      </div>
                    ));
                  })()}
                </div>
              )}

              {chartMode === 'speed' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(
                    [
                      { key: 'ttfb', label: 'Время ответа сервера TTFB (меньше — лучше)' },
                      { key: 'lcp', label: 'Оценочный LCP (меньше — лучше)' },
                    ] as const
                  ).map((m) => {
                    const maxMs = Math.max(
                      ...entitiesForChart.map((e) => e[m.key]),
                      500,
                    );
                    return (
                      <div
                        key={m.key}
                        className="space-y-2 p-3 bg-slate-50/70 rounded border border-slate-200/80"
                      >
                        <div className="text-xs font-semibold text-slate-800">
                          {m.label}
                        </div>
                        <div className="space-y-1.5">
                          {entitiesForChart.map((ent) => (
                            <div
                              key={ent.id}
                              className="flex items-center gap-2 text-xs"
                            >
                              <span className="w-32 truncate font-mono text-slate-600 shrink-0">
                                {ent.label}
                              </span>
                              <div className="flex-1 h-2 bg-slate-200 rounded-xs overflow-hidden">
                                <div
                                  className="h-full transition-all duration-300"
                                  style={{
                                    width: `${Math.max(
                                      5,
                                      Math.round((ent[m.key] / maxMs) * 100),
                                    )}%`,
                                    backgroundColor: ent.color,
                                  }}
                                />
                              </div>
                              <span className="w-16 text-right font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                {ent[m.key]} мс
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Full Side-by-Side Comparison Matrix */}
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-3 px-4">Метрика</th>
                    <th className="py-3 px-4 text-right bg-blue-50/50 text-blue-900">
                      pavelsamuta.com
                      <div className="text-[10px] font-normal text-slate-500">
                        {baselineScope === 'all'
                          ? `ср. по ${baseline.pagesCount} стр.`
                          : baselineScope === 'services'
                            ? `Услуги (${baseline.pagesCount} стр.)`
                            : `Статьи (${baseline.pagesCount} стр.)`}
                      </div>
                    </th>
                    {validDoneCompetitors.map((comp) => (
                      <th key={comp.url} className="py-3 px-4 text-right">
                        <a
                          href={comp.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-blue-600 font-mono"
                        >
                          <span className="truncate max-w-[150px]">
                            {comp.domain}
                          </span>
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        </a>
                        <div className="text-[10px] font-mono font-normal text-slate-500 truncate max-w-[170px] ml-auto">
                          {comp.path}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Средний объем текста
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold bg-blue-50/20">
                      {baseline.avgWordCount} сл.
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800"
                      >
                        {c.wordCount} сл.
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Читаемость (Flesch-Kincaid)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      {baseline.avgReadabilityScore ?? '—'}
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700"
                      >
                        {c.readabilityScore ?? '—'}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Ср. плотность топ-ключей
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold bg-blue-50/20">
                      {baseline.avgTopKeywordDensityPct.toFixed(2)}%
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800"
                      >
                        {c.avgTopKeywordDensityPct.toFixed(2)}%
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Lighthouse Performance
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      <span
                        className={scoreTone(
                          baseline.lighthouse.performanceScore,
                        )}
                      >
                        {baseline.lighthouse.performanceScore}
                      </span>
                      <div className="w-16 h-1 bg-slate-200 rounded-xs overflow-hidden ml-auto mt-1">
                        <div
                          className={`h-full ${scoreBarColor(
                            baseline.lighthouse.performanceScore,
                          )}`}
                          style={{
                            width: `${baseline.lighthouse.performanceScore}%`,
                          }}
                        />
                      </div>
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums"
                      >
                        <span
                          className={scoreTone(c.lighthouse.performanceScore)}
                        >
                          {c.lighthouse.performanceScore}
                        </span>
                        <div className="w-16 h-1 bg-slate-200 rounded-xs overflow-hidden ml-auto mt-1">
                          <div
                            className={`h-full ${scoreBarColor(
                              c.lighthouse.performanceScore,
                            )}`}
                            style={{
                              width: `${c.lighthouse.performanceScore}%`,
                            }}
                          />
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Lighthouse SEO / Accessibility / Best Practices
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      <span className={scoreTone(baseline.lighthouse.seoScore)}>
                        {baseline.lighthouse.seoScore}
                      </span>
                      {' / '}
                      <span
                        className={scoreTone(
                          baseline.lighthouse.accessibilityScore,
                        )}
                      >
                        {baseline.lighthouse.accessibilityScore}
                      </span>
                      {' / '}
                      <span
                        className={scoreTone(
                          baseline.lighthouse.bestPracticesScore,
                        )}
                      >
                        {baseline.lighthouse.bestPracticesScore}
                      </span>
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums"
                      >
                        <span className={scoreTone(c.lighthouse.seoScore)}>
                          {c.lighthouse.seoScore}
                        </span>
                        {' / '}
                        <span
                          className={scoreTone(c.lighthouse.accessibilityScore)}
                        >
                          {c.lighthouse.accessibilityScore}
                        </span>
                        {' / '}
                        <span
                          className={scoreTone(c.lighthouse.bestPracticesScore)}
                        >
                          {c.lighthouse.bestPracticesScore}
                        </span>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      TTFB / Оценочный LCP
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      {baseline.lighthouse.responseTimeMs} мс /{' '}
                      {baseline.lighthouse.estimatedLcpMs} мс
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700"
                      >
                        {c.lighthouse.responseTimeMs} мс /{' '}
                        {c.lighthouse.estimatedLcpMs} мс
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Размер HTML / Доля текста
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      {baseline.lighthouse.htmlSizeKb} КБ ·{' '}
                      {baseline.avgTextToHtmlRatio}%
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700"
                      >
                        {c.lighthouse.htmlSizeKb} КБ · {c.textToHtmlRatio}%
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Риск сдвига макета (CLS)
                    </td>
                    <td className="py-2.5 px-4 text-right bg-blue-50/20">
                      <span
                        className={`font-medium ${
                          clsLabel(baseline.lighthouse.clsRisk).tone
                        }`}
                      >
                        {clsLabel(baseline.lighthouse.clsRisk).text}
                      </span>
                    </td>
                    {validDoneCompetitors.map((c) => {
                      const info = clsLabel(c.lighthouse.clsRisk);
                      return (
                        <td key={c.url} className="py-2.5 px-4 text-right">
                          <span className={`font-medium ${info.tone}`}>
                            {info.text}
                          </span>
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Блокирующие скрипты / CSS
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 bg-blue-50/20">
                      Nethouse шаблон
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700"
                      >
                        {c.lighthouse.blockingScriptsCount ?? 0} JS /{' '}
                        {c.lighthouse.stylesheetsCount ?? 0} CSS
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Заголовки / CTA / Формы
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      {baseline.avgHeadingsCount} · {baseline.avgCtaCount} ·{' '}
                      {baseline.avgFormsCount}
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td
                        key={c.url}
                        className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700"
                      >
                        {c.headingsCount} · {c.ctaCount} · {c.formsCount}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      Микроразметка Schema.org
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-blue-50/20">
                      {baseline.schemaCoveragePct}% стр.
                    </td>
                    {validDoneCompetitors.map((c) => (
                      <td key={c.url} className="py-2.5 px-4 text-right">
                        {c.schemaTypes.length > 0 ? (
                          <span className="text-emerald-700 font-mono">
                            {c.schemaTypes.slice(0, 2).join(', ')}
                          </span>
                        ) : (
                          <span className="text-slate-400">Отсутствует</span>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Shared Keyword Density Matrix */}
            {sharedKeywordRows.length > 0 && (
              <div className="space-y-2.5">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Матрица плотности ключевых слов (%)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Сопоставление частоты наиболее выраженных терминов сайта и страниц конкурентов
                  </p>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                        <th className="py-2.5 px-4">Ключевое слово</th>
                        <th className="py-2.5 px-4 text-right bg-blue-50/50 text-blue-900">
                          pavelsamuta.com
                        </th>
                        {validDoneCompetitors.map((c) => (
                          <th
                            key={c.url}
                            className="py-2.5 px-4 text-right font-mono"
                          >
                            {c.domain}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sharedKeywordRows.map((row) => (
                        <tr
                          key={row.stem}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-2 px-4 font-medium text-slate-900">
                            {row.keyword}
                          </td>
                          <td
                            className={`py-2 px-4 text-right font-mono tabular-nums bg-blue-50/20 ${
                              row.siteDensity >= 3.5
                                ? 'text-red-600 font-semibold'
                                : row.siteDensity > 0
                                  ? 'text-slate-900'
                                  : 'text-slate-400'
                            }`}
                          >
                            {row.siteDensity.toFixed(2)}%
                          </td>
                          {row.compDensities.map((d, i) => (
                            <td
                              key={validDoneCompetitors[i].url}
                              className={`py-2 px-4 text-right font-mono tabular-nums ${
                                d >= 3.5
                                  ? 'text-amber-700 font-semibold'
                                  : d > 0
                                    ? 'text-slate-800'
                                    : 'text-slate-400'
                              }`}
                            >
                              {d.toFixed(2)}%
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Recommendations */}
            {recommendations.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Выводы по результатам бенчмаркинга
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="px-4 py-3 flex items-start gap-3 text-xs"
                    >
                      {rec.status === 'advantage' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {rec.title}
                        </div>
                        <p className="text-slate-600">{rec.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
