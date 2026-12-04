import { useState } from 'react';
import {
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  Printer,
  X,
} from 'lucide-react';
import type { AiSiteAudit, PageAuditResult } from '../types/audit.ts';
import {
  exportAuditCsv,
  exportAuditHtml,
  exportAuditJson,
  exportAuditMarkdown,
  type ExportOptions,
} from '../utils/exporters.ts';

interface ExportReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allPages: PageAuditResult[];
  filteredPages: PageAuditResult[];
  hasActiveFilter: boolean;
  inboundMap: Map<string, string[]>;
  siteAudit: AiSiteAudit | null;
}

export function ExportReportModal({
  isOpen,
  onClose,
  allPages,
  filteredPages,
  hasActiveFilter,
  inboundMap,
  siteAudit,
}: ExportReportModalProps) {
  const [scope, setScope] = useState<'all' | 'filtered'>(
    hasActiveFilter ? 'filtered' : 'all',
  );
  const [includeTechnical, setIncludeTechnical] = useState(true);
  const [includeSemantics, setIncludeSemantics] = useState(true);
  const [includeAi, setIncludeAi] = useState(true);
  const [lastExported, setLastExported] = useState<string | null>(null);

  if (!isOpen) return null;

  const targetPages =
    scope === 'filtered' && hasActiveFilter ? filteredPages : allPages;
  const scannedCount = targetPages.filter((p) => p.status === 'done').length;

  const options: ExportOptions = {
    includeTechnical,
    includeSemantics,
    includeAi,
  };

  const triggerFeedback = (label: string) => {
    setLastExported(`Файл (${label}) сформирован и загружен`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xl overflow-hidden shadow-lg">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="export-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Выгрузка отчета по аудиту
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              В выборке: {targetPages.length} URL · Просканировано: {scannedCount}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно выгрузки"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Configuration */}
        <div className="p-5 space-y-5">
          {/* Scope Selector */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Охват страниц
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer ${
                  scope === 'all'
                    ? 'border-blue-600 bg-blue-50/60 text-slate-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div>Весь сайт</div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                  {allPages.length} страниц
                </div>
              </button>
              <button
                type="button"
                disabled={!hasActiveFilter}
                onClick={() => setScope('filtered')}
                className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  scope === 'filtered' && hasActiveFilter
                    ? 'border-blue-600 bg-blue-50/60 text-slate-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div>Текущий фильтр</div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                  {hasActiveFilter
                    ? `${filteredPages.length} страниц`
                    : 'Фильтр не выбран'}
                </div>
              </button>
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-700">
              Разделы в отчете (для HTML, Markdown и JSON)
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTechnical}
                  onChange={(e) => setIncludeTechnical(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Постраничный технический и SEO-реестр (ошибки, Title, H1, слова)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSemantics}
                  onChange={(e) => setIncludeSemantics(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Семантическая плотность (Топ-10), дубли, каннибализация и ЧПУ</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAi}
                  onChange={(e) => setIncludeAi(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>AI-стратегия сайта и рекомендации Gemini по страницам</span>
              </label>
            </div>
          </div>

          {/* Format Buttons */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-700">
              Выберите формат выгрузки
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  exportAuditHtml(targetPages, inboundMap, siteAudit, options);
                  triggerFeedback('HTML-отчет');
                }}
                className="flex items-start gap-3 p-3 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 rounded-md text-left transition-colors cursor-pointer"
              >
                <Globe className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    HTML-отчет для клиента (.html)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Готовый документ с графиком плотности и печатью в PDF
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  exportAuditCsv(targetPages);
                  triggerFeedback('Таблица CSV');
                }}
                className="flex items-start gap-3 p-3 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 rounded-md text-left transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Таблица для Excel (.csv)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Все URL, HTTP-коды, мета-теги, слова, CTA и ошибки
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  exportAuditMarkdown(targetPages, inboundMap, siteAudit, options);
                  triggerFeedback('Отчет Markdown');
                }}
                className="flex items-start gap-3 p-3 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 rounded-md text-left transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Текстовый отчет (.md)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Удобен для Notion, Confluence, Google Docs и задач
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  exportAuditJson(targetPages, inboundMap, siteAudit, options);
                  triggerFeedback('JSON-снимок');
                }}
                className="flex items-start gap-3 p-3 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 rounded-md text-left transition-colors cursor-pointer"
              >
                <FileCode2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Полные данные (.json)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Структурированный архив для интеграций и истории
                  </div>
                </div>
              </button>
            </div>
          </div>

          {lastExported && (
            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 rounded-md">
              {lastExported}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Печать текущего экрана
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
