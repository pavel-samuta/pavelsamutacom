import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  LayoutTemplate,
  MousePointerClick,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ConversionVisibilityTier,
  PageAuditResult,
  PageConversionPlacement,
  PageSection,
} from '../types/audit.ts';
import { computeConversionHeatmap } from '../utils/auditAnalytics.ts';

interface ConversionHeatmapPanelProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

type PlacementFilter = 'all' | 'blind' | 'none' | 'strong';

function getHeatStyle(score: number): {
  bg: string;
  border: string;
  text: string;
  label: string;
} {
  if (score >= 70) {
    return {
      bg: 'bg-blue-600/18',
      border: 'border-blue-500/50',
      text: 'text-blue-800',
      label: 'Высокая плотность',
    };
  }
  if (score >= 45) {
    return {
      bg: 'bg-emerald-500/16',
      border: 'border-emerald-500/50',
      text: 'text-emerald-800',
      label: 'Умеренная видимость',
    };
  }
  if (score >= 20) {
    return {
      bg: 'bg-amber-500/18',
      border: 'border-amber-500/50',
      text: 'text-amber-800',
      label: 'Слабая видимость',
    };
  }
  return {
    bg: 'bg-red-500/15',
    border: 'border-red-400/60',
    text: 'text-red-800',
    label: 'Слепая зона',
  };
}

function getMicroCellBg(score: number): string {
  if (score >= 70) return 'bg-blue-600 text-white';
  if (score >= 45) return 'bg-emerald-500 text-white';
  if (score >= 20) return 'bg-amber-400 text-slate-900';
  return 'bg-red-100 text-red-700';
}

function TierStatus({ tier }: { tier: ConversionVisibilityTier }) {
  if (tier === 'none') {
    return (
      <span className="inline-flex items-center gap-1 text-red-600 font-medium">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        Нет CTA
      </span>
    );
  }
  if (tier === 'blind') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Слепой 1-й экран
      </span>
    );
  }
  if (tier === 'strong') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Сильный макет
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
      <Eye className="w-3.5 h-3.5 shrink-0" />
      Частичный охват
    </span>
  );
}

export function ConversionHeatmapPanel({
  pages,
  onInspectUrl,
}: ConversionHeatmapPanelProps) {
  const [sectionFilter, setSectionFilter] = useState<PageSection | 'all'>('all');
  const [placementFilter, setPlacementFilter] = useState<PlacementFilter>('all');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const summary = useMemo(() => computeConversionHeatmap(pages), [pages]);

  const previewPage = useMemo<PageConversionPlacement | null>(
    () =>
      previewUrl
        ? summary.pages.find((p) => p.url === previewUrl) ?? null
        : null,
    [summary.pages, previewUrl],
  );

  // Active wireframe zone heats: selected page OR selected section OR whole site
  const blueprintMetrics = useMemo(() => {
    if (previewPage) {
      return {
        scopeTitle: previewPage.title,
        scopeSubtitle: `${SECTION_LABELS[previewPage.section]} · ${previewPage.path}`,
        topScore: previewPage.topScore,
        middleScore: previewPage.middleScore,
        bottomScore: previewPage.bottomScore,
        topCaption: `${previewPage.topCtas} CTA в верхней зоне`,
        middleCaption: `${previewPage.middleCtas} CTA · ${previewPage.hasPriceMention ? 'есть ориентир цены' : 'цена не указана'}`,
        bottomCaption: `${previewPage.bottomCtas} CTA · ${previewPage.formsCount} форм(ы)`,
        visibilityScore: previewPage.visibilityScore,
        labels: previewPage.detectedLabels,
        suggestion: previewPage.layoutSuggestion,
      };
    }

    const scopedPages =
      sectionFilter === 'all'
        ? summary.pages
        : summary.pages.filter((p) => p.section === sectionFilter);

    if (scopedPages.length === 0) {
      return {
        scopeTitle: 'Весь сайт',
        scopeSubtitle: 'Нет данных сканирования',
        topScore: 0,
        middleScore: 0,
        bottomScore: 0,
        topCaption: '—',
        middleCaption: '—',
        bottomCaption: '—',
        visibilityScore: 0,
        labels: [] as string[],
        suggestion: '',
      };
    }

    const len = scopedPages.length;
    const topScore = Math.round(
      scopedPages.reduce((s, p) => s + p.topScore, 0) / len,
    );
    const middleScore = Math.round(
      scopedPages.reduce((s, p) => s + p.middleScore, 0) / len,
    );
    const bottomScore = Math.round(
      scopedPages.reduce((s, p) => s + p.bottomScore, 0) / len,
    );
    const topCov = Math.round(
      (scopedPages.filter((p) => p.topCtas > 0).length / len) * 100,
    );
    const midCov = Math.round(
      (scopedPages.filter((p) => p.middleCtas > 0).length / len) * 100,
    );
    const botCov = Math.round(
      (scopedPages.filter((p) => p.bottomCtas > 0 || p.formsCount > 0).length /
        len) *
        100,
    );
    const avgVis = Math.round(
      scopedPages.reduce((s, p) => s + p.visibilityScore, 0) / len,
    );

    const labelSet = new Set<string>();
    scopedPages.forEach((p) => p.detectedLabels.forEach((l) => labelSet.add(l)));

    return {
      scopeTitle:
        sectionFilter === 'all'
          ? 'Средний профиль по сайту'
          : `Раздел: ${SECTION_LABELS[sectionFilter]}`,
      scopeSubtitle: `${len} просканированных страниц`,
      topScore,
      middleScore,
      bottomScore,
      topCaption: `Охват 1-го экрана: ${topCov}% страниц`,
      middleCaption: `Контекстные CTA в центре: ${midCov}% страниц`,
      bottomCaption: `Финальные CTA / формы: ${botCov}% страниц`,
      visibilityScore: avgVis,
      labels: Array.from(labelSet).slice(0, 6),
      suggestion:
        topCov < 60
          ? 'Основная точка потери заявок — верхняя четверть страницы: добавьте видимую кнопку действия и контакт в Hero-блоке.'
          : 'Хорошая заметность CTA наверху; усильте среднюю и нижнюю зоны формами сбора ТЗ.',
    };
  }, [previewPage, sectionFilter, summary.pages]);

  const filteredPages = useMemo(() => {
    return summary.pages.filter((p) => {
      if (sectionFilter !== 'all' && p.section !== sectionFilter) return false;
      if (placementFilter === 'blind' && p.tier !== 'blind') return false;
      if (placementFilter === 'none' && p.tier !== 'none') return false;
      if (placementFilter === 'strong' && p.tier !== 'strong') return false;
      return true;
    });
  }, [summary.pages, sectionFilter, placementFilter]);

  const topHeat = getHeatStyle(blueprintMetrics.topScore);
  const midHeat = getHeatStyle(blueprintMetrics.middleScore);
  const botHeat = getHeatStyle(blueprintMetrics.bottomScore);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Тепловая карта конверсии и размещения CTA на страницах
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Анализ видимости кнопок заказа, форм и контактов по зонам экрана (первый экран, тело текста, финал)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(['all', 'core', 'services', 'articles', 'photoalbums'] as const).map(
            (sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  setSectionFilter(sec);
                  setPreviewUrl(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  sectionFilter === sec && !previewPage
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {sec === 'all' ? 'Все разделы' : SECTION_LABELS[sec]}
              </button>
            ),
          )}
        </div>
      </div>

      {summary.pages.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Выполните сканирование страниц, чтобы построить тепловую карту кнопок CTA, форм и конверсионных зон.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {/* Top Visual Wireframe + Section Matrix & Recommendations */}
          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 5 cols: Interactive Page Zone Wireframe Heatmap */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {blueprintMetrics.scopeTitle}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono truncate">
                    {blueprintMetrics.scopeSubtitle}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-500">Индекс CTA</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                    {blueprintMetrics.visibilityScore} / 100
                  </div>
                </div>
              </div>

              {/* Wireframe Browser Frame */}
              <div className="border border-slate-300 rounded-md overflow-hidden bg-slate-50">
                <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                  <span className="inline-flex items-center gap-1.5">
                    <LayoutTemplate className="w-3.5 h-3.5 text-slate-500" />
                    Макет экрана (3 зоны)
                  </span>
                  {previewPage && (
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(null)}
                      className="text-blue-600 hover:underline font-sans font-medium cursor-pointer"
                    >
                      Сбросить к разделу
                    </button>
                  )}
                </div>

                <div className="p-3 space-y-2">
                  {/* Zone 1: Above the fold */}
                  <div
                    className={`p-3 rounded border ${topHeat.bg} ${topHeat.border} transition-colors`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-semibold ${topHeat.text}`}>
                        1. Первый экран (0–25%)
                      </span>
                      <span
                        className={`font-mono tabular-nums text-xs font-bold ${topHeat.text}`}
                      >
                        {blueprintMetrics.topScore}% · {topHeat.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700">
                      {blueprintMetrics.topCaption}
                    </div>
                  </div>

                  {/* Zone 2: Mid-body */}
                  <div
                    className={`p-3.5 rounded border ${midHeat.bg} ${midHeat.border} transition-colors`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-semibold ${midHeat.text}`}>
                        2. Основной контент (25–75%)
                      </span>
                      <span
                        className={`font-mono tabular-nums text-xs font-bold ${midHeat.text}`}
                      >
                        {blueprintMetrics.middleScore}% · {midHeat.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700">
                      {blueprintMetrics.middleCaption}
                    </div>
                  </div>

                  {/* Zone 3: Bottom / Post-Read */}
                  <div
                    className={`p-3 rounded border ${botHeat.bg} ${botHeat.border} transition-colors`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-semibold ${botHeat.text}`}>
                        3. Финал страницы (75–100%)
                      </span>
                      <span
                        className={`font-mono tabular-nums text-xs font-bold ${botHeat.text}`}
                      >
                        {blueprintMetrics.bottomScore}% · {botHeat.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700">
                      {blueprintMetrics.bottomCaption}
                    </div>
                  </div>
                </div>
              </div>

              {blueprintMetrics.labels.length > 0 && (
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-700">
                    Обнаруженные CTA:{' '}
                  </span>
                  <span className="text-slate-600">
                    {blueprintMetrics.labels.join(' · ')}
                  </span>
                </div>
              )}

              {blueprintMetrics.suggestion && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">
                    Совет по макету:{' '}
                  </span>
                  {blueprintMetrics.suggestion}
                </div>
              )}
            </div>

            {/* Right 7 cols: Section Conversion Coverage & Layout Improvements */}
            <div className="lg:col-span-7 space-y-5">
              {/* Section Coverage Table */}
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Карта конверсионных зон по разделам сайта
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-3">Раздел</th>
                        <th className="py-2 px-2.5 text-right">1-й экран</th>
                        <th className="py-2 px-2.5 text-right">Центр</th>
                        <th className="py-2 px-2.5 text-right">Низ</th>
                        <th className="py-2 px-2.5 text-right">Формы</th>
                        <th className="py-2 px-2.5 text-right">Цены</th>
                        <th className="py-2 px-3 text-right">Индекс CTA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {summary.sections.map((sec) => (
                        <tr
                          key={sec.section}
                          onClick={() => {
                            setSectionFilter(sec.section);
                            setPreviewUrl(null);
                          }}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-2 px-3 font-sans font-medium text-slate-900">
                            {SECTION_LABELS[sec.section]}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <span
                              className={
                                sec.topCoveragePct < 40
                                  ? 'text-red-600 font-semibold'
                                  : 'text-slate-700'
                              }
                            >
                              {sec.topCoveragePct}%
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-700">
                            {sec.middleCoveragePct}%
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-700">
                            {sec.bottomCoveragePct}%
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-700">
                            {sec.formsCoveragePct}%
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-700">
                            {sec.priceCoveragePct}%
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900">
                            {sec.avgVisibilityScore} / 100
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Actionable Layout Suggestions */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">
                  Рекомендации по улучшению макета ({summary.recommendations.length})
                </div>
                <div className="space-y-2">
                  {summary.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3 border border-slate-200 rounded-md space-y-1 bg-slate-50/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <MousePointerClick
                            className={`w-3.5 h-3.5 shrink-0 ${
                              rec.priority === 'high'
                                ? 'text-red-600'
                                : 'text-amber-600'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {rec.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {rec.affectedCount} стр.
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 pl-5">{rec.detail}</p>
                      <p className="text-xs text-slate-800 pl-5 font-medium">
                        Макет: {rec.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Page-Level On-Page Placement Table */}
          <div>
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['all', `Все (${summary.pages.length})`],
                    ['blind', `Слепой 1-й экран (${summary.blindHeroCount})`],
                    ['none', `Нет CTA/форм (${summary.zeroCtaCount})`],
                    [
                      'strong',
                      `Сильный макет (${summary.pages.filter((p) => p.tier === 'strong').length})`,
                    ],
                  ] as Array<[PlacementFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPlacementFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      placementFilter === key
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">
                Клик по строке показывает карту зон страницы в макете выше
              </span>
            </div>

            <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
              {filteredPages.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Нет страниц под выбранный фильтр размещения CTA.
                </div>
              ) : (
                filteredPages.map((item) => {
                  const isPreview = previewUrl === item.url;
                  return (
                    <div
                      key={item.url}
                      onClick={() =>
                        setPreviewUrl(isPreview ? null : item.url)
                      }
                      className={`px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isPreview ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-slate-900 truncate max-w-md">
                            {item.title}
                          </span>
                          <span className="text-slate-300">·</span>
                          <TierStatus tier={item.tier} />
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {item.path}
                        </div>
                        <div className="text-xs text-slate-600">
                          {item.layoutSuggestion}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {/* 3-Zone Mini Heatmap Strip */}
                        <div
                          className="grid grid-cols-3 gap-1 w-36 font-mono tabular-nums text-[10px] text-center"
                          title="Интенсивность CTA по зонам: 1-й экран / Центр / Низ"
                        >
                          <div
                            className={`py-1 rounded-xs font-semibold ${getMicroCellBg(item.topScore)}`}
                          >
                            В: {item.topCtas}
                          </div>
                          <div
                            className={`py-1 rounded-xs font-semibold ${getMicroCellBg(item.middleScore)}`}
                          >
                            Ц: {item.middleCtas}
                          </div>
                          <div
                            className={`py-1 rounded-xs font-semibold ${getMicroCellBg(item.bottomScore)}`}
                          >
                            Н: {item.bottomCtas}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums w-16">
                          <div className="text-[10px] text-slate-400">
                            CTA / Форм
                          </div>
                          <div className="text-xs font-semibold text-slate-900">
                            {item.ctaCount} / {item.formsCount}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums w-14">
                          <div className="text-[10px] text-slate-400">
                            Индекс
                          </div>
                          <div className="text-xs font-bold text-slate-900">
                            {item.visibilityScore}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectUrl(item.url);
                          }}
                          title="Открыть в инспекторе страницы"
                          className="p-1.5 text-slate-500 hover:text-blue-600 border border-slate-200 rounded-md bg-white cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
