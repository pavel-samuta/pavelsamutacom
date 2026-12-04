import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  ContentGapStatus,
  IndustryKeywordTopic,
  PageAuditResult,
} from '../types/audit.ts';
import { analyzeContentGaps } from '../utils/auditAnalytics.ts';

type GapFilter = 'all' | ContentGapStatus;

interface ContentGapPanelProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

const CUSTOM_TOPICS_KEY = 'pavelsamuta_custom_gap_topics_v1';

function loadCustomTopics(): IndustryKeywordTopic[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TOPICS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ContentGapPanel({ pages, onInspectUrl }: ContentGapPanelProps) {
  const [customTopics, setCustomTopics] = useState<IndustryKeywordTopic[]>(() =>
    loadCustomTopics(),
  );
  const [statusFilter, setStatusFilter] = useState<GapFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicKeywords, setNewTopicKeywords] = useState('');
  const [newTopicType, setNewTopicType] = useState<'Услуга' | 'Статья' | 'Услуга + Статья'>('Услуга');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const results = useMemo(
    () => analyzeContentGaps(pages, customTopics),
    [pages, customTopics],
  );

  const gapCount = results.filter((r) => r.status === 'gap').length;
  const weakCount = results.filter((r) => r.status === 'weak').length;
  const coveredCount = results.filter((r) => r.status === 'covered').length;
  const coveragePct =
    results.length > 0 ? Math.round((coveredCount / results.length) * 100) : 0;

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (q) {
          const hay = [
            r.topic.topic,
            r.topic.category,
            ...r.topic.patterns,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank: Record<ContentGapStatus, number> = {
          gap: 0,
          weak: 1,
          covered: 2,
        };
        return rank[a.status] - rank[b.status];
      });
  }, [results, statusFilter, searchQuery]);

  const handleSaveCustomTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTopicTitle.trim();
    if (!title) return;

    const patterns = newTopicKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 2);
    if (patterns.length === 0) {
      patterns.push(title.toLowerCase());
    }

    const slugBase = patterns[0]
      .replace(/[^a-zа-я0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '');

    const newTopic: IndustryKeywordTopic = {
      id: `custom-${Date.now()}`,
      topic: title,
      category: 'Услуги и инжиниринг',
      recommendedPageType: newTopicType,
      patterns,
      suggestedSlug:
        newTopicType === 'Статья'
          ? `/articles/${slugBase || 'novaya-tema'}`
          : `/services/${slugBase || 'novaya-usluga'}`,
      suggestedTitle: `${title} — разработка и инжиниринг на заказ`,
      rationale: 'Пользовательский отраслевой запрос для проверки тематического авторитета.',
      isCustom: true,
    };

    const next = [newTopic, ...customTopics];
    setCustomTopics(next);
    try {
      localStorage.setItem(CUSTOM_TOPICS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
    setNewTopicTitle('');
    setNewTopicKeywords('');
    setShowAddForm(false);
  };

  const handleDeleteCustom = (id: string) => {
    const next = customTopics.filter((t) => t.id !== id);
    setCustomTopics(next);
    try {
      localStorage.setItem(CUSTOM_TOPICS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const handleCopyBrief = async (res: (typeof results)[number]) => {
    const text = `Тема: ${res.topic.topic}\nТип: ${res.topic.recommendedPageType}\nРекомендуемый URL: ${res.topic.suggestedSlug}\nЧерновик Title: ${res.topic.suggestedTitle}\nКлючевые слова: ${res.topic.patterns.join(', ')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(res.topic.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Пробелы контента и тематический охват (Content Gap)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            Покрытие отраслевых тем: {coveredCount} из {results.length} ({coveragePct}%) · Пробелы: {gapCount} · Слабое покрытие: {weakCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            {(
              [
                ['all', `Все · ${results.length}`],
                ['gap', `Пробелы · ${gapCount}`],
                ['weak', `Слабо · ${weakCount}`],
                ['covered', `Покрыто · ${coveredCount}`],
              ] as Array<[GapFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Проверить свою тему
          </button>
        </div>
      </div>

      {/* Search + Custom Topic Form */}
      <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/50 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Фильтр по отрасли, стандарту или ключу..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSaveCustomTopic}
            className="p-3.5 bg-white border border-slate-200 rounded-md grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Название инженерной темы / услуги
              </label>
              <input
                type="text"
                required
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                placeholder="Например: Проектирование гидроцилиндров"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="md:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Ключевые основы через запятую
              </label>
              <input
                type="text"
                value={newTopicKeywords}
                onChange={(e) => setNewTopicKeywords(e.target.value)}
                placeholder="гидроцилиндр, гидравлик, уплотнен"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Тип страницы
              </label>
              <select
                value={newTopicType}
                onChange={(e) =>
                  setNewTopicType(
                    e.target.value as 'Услуга' | 'Статья' | 'Услуга + Статья',
                  )
                }
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="Услуга">Услуга</option>
                <option value="Статья">Статья</option>
                <option value="Услуга + Статья">Услуга + Статья</option>
              </select>
            </div>
            <div className="md:col-span-2 flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                Добавить
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
              <th className="py-2.5 px-5">Отраслевая тема и обоснование</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Формат</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Статус покрытия</th>
              <th className="py-2.5 px-5">Текущие страницы или бриф на создание</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredResults.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                  По выбранному фильтру тем не найдено.
                </td>
              </tr>
            ) : (
              filteredResults.map((res) => (
                <tr key={res.topic.id} className="hover:bg-slate-50/70 align-top">
                  <td className="py-3.5 px-5 max-w-md space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {res.topic.topic}
                      </span>
                      {res.topic.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(res.topic.id)}
                          title="Удалить пользовательскую тему"
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {res.topic.category} · Ключи: {res.topic.patterns.slice(0, 4).join(', ')}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {res.topic.rationale}
                    </p>
                  </td>

                  <td className="py-3.5 px-4 text-slate-700 font-medium whitespace-nowrap">
                    {res.topic.recommendedPageType}
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {res.status === 'gap' && (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-red-600">
                          <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                          Пробел (нет страниц)
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          0 целевых URL
                        </div>
                      </div>
                    )}
                    {res.status === 'weak' && (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Упомянуто вскользь
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {res.bodyMentionPagesCount} стр. ({res.totalBodyOccurrences} упом.)
                        </div>
                      </div>
                    )}
                    {res.status === 'covered' && (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Покрыто
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {res.dedicatedMatches.length} целев. · {res.bodyMentionPagesCount} в тексте
                        </div>
                      </div>
                    )}
                  </td>

                  <td className="py-3.5 px-5 min-w-[260px]">
                    {res.dedicatedMatches.length > 0 ? (
                      <div className="space-y-1.5">
                        {res.dedicatedMatches.slice(0, 3).map((m) => (
                          <button
                            key={m.url}
                            type="button"
                            onClick={() => onInspectUrl(m.url)}
                            className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 border border-slate-200 hover:border-blue-400 rounded bg-white transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] text-slate-500 truncate">
                                {SECTION_LABELS[m.section]} ·{' '}
                                <span className="font-mono">{m.path}</span>
                              </div>
                              <div className="text-xs font-medium text-slate-900 truncate">
                                {m.title}
                              </div>
                            </div>
                            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>
                        ))}
                        {res.dedicatedMatches.length > 3 && (
                          <div className="text-[11px] text-slate-500 font-mono">
                            + еще {res.dedicatedMatches.length - 3} стр.
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="text-xs font-medium text-slate-900">
                          {res.topic.suggestedTitle}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 break-all">
                          {res.topic.suggestedSlug}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyBrief(res)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          {copiedId === res.topic.id ? (
                            <>
                              <Check className="w-3 h-3" />
                              Бриф скопирован
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Скопировать ТЗ на страницу
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
