import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  EyeOff,
  FileText,
  Layers,
  Link2,
  ListOrdered,
  Rocket,
  Share2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type {
  BusinessAuditPillarId,
  PageAuditResult,
  PavelsamutaGrowthTrack,
} from '../types/audit.ts';
import { computeBusinessAuditFramework } from '../utils/auditAnalytics.ts';

interface BusinessAuditMatrixPanelProps {
  pages: PageAuditResult[];
  onInspectUrl: (url: string) => void;
}

type MatrixFilterMode = BusinessAuditPillarId | 'all' | 'growth_plan';

const CASE_SIX_BLOCKS = [
  { block: 'Исходная ситуация', hint: 'Что не работало и чем это угрожало предприятию' },
  { block: 'Ограничение', hint: 'Почему обычная замена, закупка или доработка не решала задачу' },
  { block: 'Ваша роль', hint: 'Какие решения и этапы находились в вашей ответственности' },
  { block: 'Инженерное изменение', hint: 'Что именно изменили в конструкции, технологии или организации изготовления' },
  { block: 'Проверка', hint: 'Как подтвердили работоспособность и соответствие требованиям' },
  { block: 'Экономический результат', hint: 'С чем сравнивали, за какой период, какие затраты учли' },
];

function pillarIcon(id: BusinessAuditPillarId) {
  if (id === 'tech_ux') {
    return <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />;
  }
  if (id === 'sales_trust') {
    return <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  return <Share2 className="w-4 h-4 text-amber-600 shrink-0" />;
}

function scoreColor(pct: number): string {
  if (pct >= 80) return 'text-emerald-700';
  if (pct >= 55) return 'text-amber-700';
  return 'text-red-600';
}

function barColor(pct: number): string {
  if (pct >= 80) return 'bg-emerald-600';
  if (pct >= 55) return 'bg-amber-500';
  return 'bg-red-600';
}

function trackStatusMeta(status: PavelsamutaGrowthTrack['status']) {
  if (status === 'ok') {
    return {
      label: 'В порядке',
      textClass: 'text-emerald-700',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />,
    };
  }
  if (status === 'partial') {
    return {
      label: 'Нужно усилить',
      textClass: 'text-amber-700',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />,
    };
  }
  return {
    label: status === 'detected' ? 'Выявлен разрыв' : 'Приоритет',
    textClass: 'text-red-600',
    icon: <AlertOctagon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />,
  };
}

export function BusinessAuditMatrixPanel({
  pages,
  onInspectUrl,
}: BusinessAuditMatrixPanelProps) {
  const [selectedMode, setSelectedMode] =
    useState<MatrixFilterMode>('growth_plan');
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>(null);
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(null);
  const [copiedPost, setCopiedPost] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<
    'kd_3d_sheet_cad' | 'reverse_import' | 'tender_rnd' | 'viz_audit'
  >('kd_3d_sheet_cad');
  const [copiedBlueprintId, setCopiedBlueprintId] = useState<string | null>(null);

  const summary = useMemo(
    () => computeBusinessAuditFramework(pages),
    [pages],
  );

  const activeBlueprint = useMemo(
    () =>
      summary.serviceGroupBlueprints.find((b) => b.groupId === activeGroupId) ??
      summary.serviceGroupBlueprints[0] ??
      null,
    [summary.serviceGroupBlueprints, activeGroupId],
  );

  const handleCopyBlueprint = async () => {
    if (!activeBlueprint) return;
    const text = [
      `=== ${activeBlueprint.groupTitle} ===`,
      '',
      '1. ЧТО ПРИСЛАТЬ НА СТАРТЕ:',
      ...activeBlueprint.sendChecklist.map((item) => `• ${item}`),
      '',
      '2. ЧТО ПОЛУЧАЕТЕ НА ВЫХОДЕ:',
      ...activeBlueprint.outputDeliverables.map((item) => `• ${item}`),
      '',
      '3. УСЛОВИЯ ЗАПУСКА И ОГРАНИЧЕНИЯ:',
      activeBlueprint.launchAndFilter,
      '',
      `4. ПРЯМОЕ ДЕЙСТВИЕ (якорь на форму загрузки #application-form-52):`,
      `Кнопка: ${activeBlueprint.ctaAnchorText} (#application-form-52)`,
      'Альтернатива: Telegram / WhatsApp / order@pavelsamuta.com (NDA до отправки закрытых файлов)',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBlueprintId(activeBlueprint.groupId);
      window.setTimeout(() => setCopiedBlueprintId(null), 2000);
    } catch {
      // Clipboard blocked in sandboxed context
    }
  };

  const handleCopyDc36Post = async () => {
    const post = summary.dc36PostDraft;
    if (!post.scene) return;
    const formatted = [
      'Кейс: Листовой корпус DC36 (900 ВА)',
      '',
      `1. Сцена: ${post.scene}`,
      '',
      `2. Один объект: ${post.singleObject}`,
      '',
      `3. Числа через аналогии: ${post.numbersViaAnalogies}`,
      '',
      `4. Момент неудачи (где спотыкаются в CAD): ${post.failureMoment}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedPost(true);
      window.setTimeout(() => setCopiedPost(false), 2000);
    } catch {
      // Clipboard blocked in sandboxed context; ignore safely
    }
  };

  const visibleChecks = useMemo(() => {
    if (selectedMode === 'growth_plan') return [];
    if (selectedMode === 'all') {
      return summary.pillars.flatMap((p) => p.checks);
    }
    return (
      summary.pillars.find((p) => p.id === selectedMode)?.checks ?? []
    );
  }, [summary.pillars, selectedMode]);

  const growthIssuesCount = useMemo(
    () =>
      summary.pavelsamutaGrowthTracks.filter((t) => t.status !== 'ok').length,
    [summary.pavelsamutaGrowthTracks],
  );

  const renderGrowthTrack = (track: PavelsamutaGrowthTrack) => {
    const meta = trackStatusMeta(track.status);
    const affectedCount = track.affectedPages.length;
    const isExpanded = expandedTrackId === track.id;

    return (
      <div key={track.id} className="bg-white">
        <div className="px-4 py-3.5 flex flex-col md:flex-row md:items-start justify-between gap-3 hover:bg-slate-50/70 transition-colors">
          <div className="flex items-start gap-3 min-w-0">
            {meta.icon}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-slate-900">
                  {track.title}
                </span>
                <span className="text-slate-300">·</span>
                <span className={`text-xs font-semibold ${meta.textClass}`}>
                  {meta.label}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  {track.evidenceLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600">{track.problemSummary}</p>
              <p className="text-xs text-slate-900 font-medium">
                Рекомендация: {track.actionPlan}
              </p>
              <div className="text-[11px] font-mono text-slate-500">
                Раздел Nethouse: {track.nethousePath}
              </div>
            </div>
          </div>

          <div className="pl-7 md:pl-0 shrink-0">
            {affectedCount > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setExpandedTrackId(isExpanded ? null : track.id)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Детали ({affectedCount})
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="text-xs font-medium text-slate-500 px-2 py-1 whitespace-nowrap">
                {track.status === 'ok' ? 'ОК' : 'Рекомендация'}
              </span>
            )}
          </div>
        </div>

        {isExpanded && affectedCount > 0 && (
          <div className="px-4 pb-3.5 pt-1 pl-11 bg-slate-50/40">
            <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-200 max-h-56 overflow-y-auto">
              {track.affectedPages.map((ap, idx) => (
                <button
                  key={`${track.id}-${ap.url}-${idx}`}
                  type="button"
                  onClick={() => onInspectUrl(ap.url)}
                  className="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-800 truncate">
                        {ap.path}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {SECTION_LABELS[ap.section]}
                      </span>
                    </div>
                    <div className="text-[11px] text-red-700 truncate">
                      {ap.reason}
                    </div>
                  </div>
                  <span className="text-blue-600 font-medium shrink-0 inline-flex items-center gap-1 whitespace-nowrap">
                    Инспектор
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-md bg-slate-100 text-slate-800 shrink-0 mt-0.5">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Аудит квалификации обращений, позиционирования и доверия
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              pavelsamuta.com · Как сайт превращает производственную проблему в квалифицированное обращение и передаётся внутри предприятия
            </p>
          </div>
        </div>

        {summary.scannedCount > 0 && (
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-xs font-mono tabular-nums text-slate-600">
              Базовая готовность:{' '}
              <strong className={scoreColor(summary.overallReadinessPct)}>
                {summary.overallReadinessPct}%
              </strong>
            </div>
            <div className="w-24 h-1.5 bg-slate-100 rounded-xs overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${barColor(
                  summary.overallReadinessPct,
                )}`}
                style={{ width: `${summary.overallReadinessPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {summary.scannedCount === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Запустите сканирование страниц, чтобы проверить позиционирование первого экрана, доказательную базу кейсов, сценарии входа, имена PDF для передачи внутри предприятия и технический фундамент.
        </div>
      ) : (
        <div className="p-5 space-y-6">
          {/* 4 Mode Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setSelectedMode('growth_plan')}
              className={`text-left border rounded-md p-4 transition-colors cursor-pointer ${
                selectedMode === 'growth_plan'
                  ? 'border-blue-600 bg-blue-50/35'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 min-w-0">
                  <Rocket className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    Конверсия проблемы в запрос
                  </span>
                </div>
                <span className="text-sm font-bold font-mono tabular-nums text-blue-700 shrink-0">
                  6 фокусов
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">
                Позиционирование Hero, кейсы по 6 блокам, 5 входов и передача внутри завода
              </p>
              <div className="mt-3 w-full h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{
                    width: `${Math.round(((6 - growthIssuesCount) / 6) * 100)}%`,
                  }}
                />
              </div>
              <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-600">
                Требуют внимания: {growthIssuesCount} из 6
              </div>
            </button>

            {summary.pillars.map((pillar) => {
              const isSelected = selectedMode === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => setSelectedMode(pillar.id)}
                  className={`text-left border rounded-md p-4 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/35'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 min-w-0">
                      {pillarIcon(pillar.id)}
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {pillar.title}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-bold font-mono tabular-nums shrink-0 ${scoreColor(
                        pillar.scorePct,
                      )}`}
                    >
                      {pillar.scorePct}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">
                    {pillar.subtitle}
                  </p>
                  <div className="mt-3 w-full h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${barColor(
                        pillar.scorePct,
                      )}`}
                      style={{ width: `${pillar.scorePct}%` }}
                    />
                  </div>
                  <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-600">
                    {pillar.primaryMetricValue}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setSelectedMode('growth_plan')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'growth_plan'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Позиционирование и квалификация (6)
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Технический чек-лист (12)
              </button>
              {summary.pillars.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedMode(p.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    selectedMode === p.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.id === 'tech_ux'
                    ? 'Техника и UX'
                    : p.id === 'sales_trust'
                      ? 'Продажи и доверие'
                      : 'Контент и OG'}
                </button>
              ))}
            </div>
          </div>

          {/* Mode A: Problem-to-Inquiry Qualification Audit */}
          {selectedMode === 'growth_plan' ? (
            <div className="space-y-7">
              {/* 1. Hero Semantic Gap + What Already Works */}
              {summary.heroAudit && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left: Hero Gap & Proposed Copy */}
                  <div className="lg:col-span-7 border border-slate-200 rounded-md overflow-hidden bg-white flex flex-col">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Вход через услугу vs ценность через результат (Первый экран)
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          summary.heroAudit.hasNarrowServiceFraming
                            ? 'text-red-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {summary.heroAudit.hasNarrowServiceFraming
                          ? 'Обнаружено сужение рамки в H1'
                          : 'Проверьте границы ответственности'}
                      </span>
                    </div>

                    <div className="p-4 space-y-4 text-xs flex-1">
                      <div className="border-l-2 border-red-400 pl-3 py-0.5">
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          Текущий заголовок на главной (зафиксировано при сканировании)
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5">
                          «{summary.heroAudit.detectedH1}»
                        </div>
                        <p className="text-slate-600 mt-1">
                          По содержанию сайт предлагает инженерное решение с сопровождением до изготовления и воспроизводимого результата, но первый экран задаёт узкую рамку «лендинга чертежей».
                        </p>
                      </div>

                      <div className="border border-blue-200 bg-blue-50/35 rounded-md p-3.5 space-y-2">
                        <div className="text-[11px] font-semibold text-blue-800 uppercase tracking-wide">
                          Предлагаемый первый экран (иерархия: проблема → ответственность → результат)
                        </div>
                        <div className="text-sm font-bold text-slate-900 leading-snug">
                          {summary.heroAudit.proposedH1}
                        </div>
                        <p className="text-slate-700">
                          {summary.heroAudit.proposedLead}
                        </p>
                        <p className="text-slate-700">
                          {summary.heroAudit.proposedSublead}
                        </p>
                        <p className="text-[11px] text-slate-600 font-medium">
                          {summary.heroAudit.proposedServicesLine}
                        </p>
                        <div className="pt-1 flex flex-wrap items-center gap-3">
                          <span className="inline-block px-3 py-1.5 bg-slate-900 text-white font-semibold rounded-md text-xs">
                            {summary.heroAudit.proposedCta}
                          </span>
                          <span className="text-[11px] text-slate-600">
                            {summary.heroAudit.proposedCtaNote}
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-600">
                        <strong>Границы обещания «до результата»:</strong> {summary.heroAudit.boundaryRule}
                      </p>
                    </div>
                  </div>

                  {/* Right: 1. What already works on the site */}
                  <div className="lg:col-span-5 border border-slate-200 rounded-md overflow-hidden bg-white">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                      <span className="text-xs font-bold text-slate-900">
                        1. Что уже работает на продажу (не переписывать с нуля)
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {summary.workingFoundations.map((item) => (
                        <div key={item.title} className="px-4 py-2.5 flex items-start gap-2.5 text-xs">
                          {item.detected ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">
                              {item.title}
                            </div>
                            <p className="text-slate-600 mt-0.5 leading-relaxed">
                              {item.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Diagnostic Checklist of the 6 Core Audit Tracks */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Диагностика ключевых точек перестройки сайта (по результатам сканирования)
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
                  {summary.pavelsamutaGrowthTracks.map(renderGrowthTrack)}
                </div>
              </div>

              {/* 3. Case Evidence: Existing Claims + 6-Block Proof Spec */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    3. Доказательства вокруг существующих кейсов (не добавлять новые цифры, а раскрыть имеющиеся)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Для $4,7 млн важно разграничить фактическую экономию, предотвращённые потери и расчётный эффект; для ресурса «в 2,5 раза» — указать подтверждение (эксплуатация, испытания или расчёт).
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {summary.caseProofClaims.map((c) => (
                    <div
                      key={c.id}
                      className="border border-slate-200 rounded-md p-3.5 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {c.claimTitle}
                        </span>
                        <span
                          className={`font-mono text-[11px] font-semibold shrink-0 ${
                            c.hasFull6BlockProof
                              ? 'text-emerald-700'
                              : c.foundOnUrls.length > 0
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {c.hasFull6BlockProof
                            ? 'Раскрыт по 6 блокам'
                            : c.foundOnUrls.length > 0
                              ? `Найдено на ${c.foundOnUrls.length} стр. · нет базы расчёта`
                              : 'Не найден в текущей выборке'}
                        </span>
                      </div>
                      <p className="text-slate-600">{c.specificVerificationGap}</p>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                        <th className="py-2 px-4 w-56">Блок кейса</th>
                        <th className="py-2 px-4">Что раскрыть для каждого кейса</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {CASE_SIX_BLOCKS.map((row) => (
                        <tr key={row.block} className="bg-white">
                          <td className="py-2 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {row.block}
                          </td>
                          <td className="py-2 px-4 text-slate-600">{row.hint}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Verified Facts Registry Table (4 Key Cases) */}
                {summary.caseFactsRegistry.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          Реестр проверенных фактов по 4 кейсам (эталон для синхронизации сайта)
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Разграничение «измерено / инженерная оценка / расчётный сценарий», документ-источник и дата, к которым приводятся главная, /photoalbums, услуги и гайд.
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                            <th className="py-2.5 px-3 w-44">Кейс</th>
                            <th className="py-2.5 px-3">Расхождения на сайте</th>
                            <th className="py-2.5 px-3">Эталонная формулировка</th>
                            <th className="py-2.5 px-3 w-48">Измерено / оценка</th>
                            <th className="py-2.5 px-3 w-52">Документ-источник и дата</th>
                            <th className="py-2.5 px-3 text-right w-28">Страница</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {summary.caseFactsRegistry.map((row) => (
                            <tr key={row.caseId} className="hover:bg-slate-50/70 align-top">
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                <div>{row.caseName}</div>
                                {row.detectedOnLivePages.length > 0 && (
                                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                                    Найдено: {row.detectedOnLivePages.join(', ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-amber-800 leading-relaxed">
                                {row.siteDiscrepancies}
                              </td>
                              <td className="py-2.5 px-3 text-slate-800 leading-relaxed">
                                {row.verifiedClaim}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 leading-relaxed">
                                {row.measurementLabel}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 leading-relaxed">
                                <div>{row.sourceDocument}</div>
                                <div className="text-[11px] font-mono text-slate-500 mt-1">
                                  Дата: {row.dateLabel}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onInspectUrl(row.canonicalUrl)}
                                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium cursor-pointer whitespace-nowrap"
                                >
                                  Инспектор
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* DC36 Post Blueprint per Checklist */}
                {summary.dc36PostDraft.scene && (
                  <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                      <span className="text-xs font-bold text-slate-900">
                        Каркас поста из кейса DC36 (сцена → один объект → числа через аналогии → момент неудачи)
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyDc36Post}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedPost ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Скопировано
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Скопировать каркас
                          </>
                        )}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
                      <div className="p-3.5 space-y-2.5">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            1. Сцена
                          </div>
                          <p className="text-slate-700 mt-0.5 leading-relaxed">
                            {summary.dc36PostDraft.scene}
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            2. Один объект
                          </div>
                          <p className="text-slate-700 mt-0.5 leading-relaxed">
                            {summary.dc36PostDraft.singleObject}
                          </p>
                        </div>
                      </div>
                      <div className="p-3.5 space-y-2.5">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            3. Числа через аналогии
                          </div>
                          <p className="text-slate-700 mt-0.5 leading-relaxed">
                            {summary.dc36PostDraft.numbersViaAnalogies}
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            4. Момент неудачи (инженерный риск)
                          </div>
                          <p className="text-slate-700 mt-0.5 leading-relaxed">
                            {summary.dc36PostDraft.failureMoment}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. 8-Step Homepage Sequence & 5. Entry Scenarios */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-5 space-y-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-700 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      4. Целевая последовательность главной (8 блоков без повторов)
                    </h3>
                  </div>
                  <div className="border border-slate-200 rounded-md divide-y divide-slate-200 bg-white">
                    {summary.homepageSequence.map((blk) => (
                      <div key={blk.step} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                        <span className="font-mono font-bold text-slate-500 tabular-nums shrink-0 mt-0.5">
                          0{blk.step}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">
                            {blk.title}
                          </div>
                          <p className="text-slate-600 mt-0.5">{blk.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="xl:col-span-7 space-y-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      5. Поиск, соцсети и реклама: 5 входов → единая логика
                    </h3>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                          <th className="py-2 px-3">Вход</th>
                          <th className="py-2 px-3">Содержание посадочной</th>
                          <th className="py-2 px-3">Целевое действие</th>
                          <th className="py-2 px-3 text-right">Страницы</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {summary.entryScenarios.map((sc) => (
                          <tr key={sc.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-semibold text-slate-900 align-top">
                              {sc.entryChannel}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 align-top">
                              {sc.requiredContent}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800 font-medium align-top">
                              {sc.targetAction}
                            </td>
                            <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                              {sc.matchedPages.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => onInspectUrl(sc.matchedPages[0].url)}
                                  className="text-blue-600 hover:text-blue-800 font-mono tabular-nums font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  {sc.matchedPages.length} стр.
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              ) : (
                                <span className="text-red-600 font-semibold">
                                  Нет
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* 6. Enterprise Internal Handoff + 7. Separate Verification Scope */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 border border-slate-200 rounded-md overflow-hidden bg-white">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">
                      6. Материалы для передачи внутри предприятия (Инженер → Тех. директор → Руководитель)
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {summary.enterpriseHandoffDocs.map((doc) => (
                      <div key={doc.title} className="px-4 py-2.5 text-xs">
                        <div className="flex items-start gap-2">
                          <FileText className="w-3.5 h-3.5 text-blue-700 mt-0.5 shrink-0" />
                          <div>
                            <div className="font-semibold text-slate-900">
                              {doc.title}
                            </div>
                            <div className="text-slate-600 mt-0.5">
                              {doc.purpose}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className="px-4 py-3 bg-amber-50/40 text-xs space-y-1">
                      <div className="font-semibold text-slate-900">
                        Названия PDF без открытия (вместо технических имён):
                      </div>
                      <p className="text-slate-600">
                        Например, вместо <code className="font-mono text-slate-800">MediaKit_Pavel_Samuta_2026_10_pages.pdf</code> используйте «Павел Самута: компетенции, проекты и порядок работы».
                      </p>
                      {summary.technicalPdfFilesDetected.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <div className="text-[11px] font-semibold text-red-700">
                            Обнаружены технические имена файлов при сканировании:
                          </div>
                          {summary.technicalPdfFilesDetected.slice(0, 5).map((pdf) => (
                            <div
                              key={pdf.url}
                              className="text-[11px] font-mono text-slate-700 truncate"
                            >
                              {pdf.pagePath} → {pdf.filename}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 border border-slate-200 rounded-md overflow-hidden bg-white">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                    <EyeOff className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">
                      7. Что проверять отдельно (вне текстового/HTML-анализа)
                    </span>
                  </div>
                  <div className="p-4 space-y-2.5 text-xs">
                    <p className="text-slate-600">
                      Статический разбор страниц не заменяет полевого тестирования. Отдельно требуется проверить:
                    </p>
                    <ul className="space-y-1.5 text-slate-700">
                      {summary.unverifiedSeparately.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span className="text-slate-400 font-mono">—</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* 8. Navigation Menu Consistency, Slug-vs-Anchor & Ordering Audit */}
              <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListOrdered className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">
                      8. Аудит навигационного меню (именование, слаг ↔ анкор, порядок)
                    </span>
                  </div>
                  {summary.navigationAudit && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 flex flex-wrap items-center gap-x-2">
                      <span>Пунктов: {summary.navigationAudit.items.length}</span>
                      <span className="text-slate-300">·</span>
                      <span
                        className={
                          summary.navigationAudit.namingStyleMixed
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {summary.navigationAudit.namingStyleMixed
                          ? `Смешанный стиль (${summary.navigationAudit.personalizedCount} личных / ${summary.navigationAudit.impersonalCount} обезличенных)`
                          : 'Единый стиль именования'}
                      </span>
                      {summary.navigationAudit.contactsPosition !== null && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span
                            className={
                              summary.navigationAudit.contactsBeforeEvidence
                                ? 'text-red-600 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            Контакты на позиции #{summary.navigationAudit.contactsPosition}
                            {summary.navigationAudit.casesOrReviewsPosition !== null
                              ? ` (доказательства с #${summary.navigationAudit.casesOrReviewsPosition})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {!summary.navigationAudit ? (
                  <div className="p-4 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span>
                      В текущем снимке ещё нет извлечённой структуры верхнего меню. Пересканируйте главную страницу (<code className="font-mono">/</code>), а также <code className="font-mono">/photoalbums</code> и <code className="font-mono">/otvety-na-chasto-zadavaemye-voprosy-faq</code>, чтобы сверить пункты меню и фактическое содержимое.
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectUrl('https://pavelsamuta.com/')}
                      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      Открыть главную
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="p-4 space-y-5 text-xs">
                    {/* Live Order & Naming Style Grid */}
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                      <div className="xl:col-span-6 border border-slate-200 rounded-md overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-semibold text-slate-800">
                          Фактический порядок пунктов в верхнем меню
                        </div>
                        <div className="divide-y divide-slate-200">
                          {summary.navigationAudit.items.map((item) => (
                            <div
                              key={`${item.order}-${item.path}`}
                              className="px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="font-mono tabular-nums font-bold text-slate-500 shrink-0">
                                  0{item.order}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">
                                  {item.text}
                                </span>
                                <span className="text-slate-300 shrink-0">·</span>
                                <button
                                  type="button"
                                  onClick={() => onInspectUrl(item.href)}
                                  className="font-mono text-[11px] text-blue-600 hover:text-blue-800 truncate cursor-pointer"
                                  title={item.href}
                                >
                                  {item.path}
                                </button>
                              </div>
                              <span
                                className={`text-[11px] font-medium shrink-0 whitespace-nowrap ${
                                  item.isPersonalized
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                                }`}
                              >
                                {item.isPersonalized ? 'Личный бренд' : 'Обезличенный'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="xl:col-span-6 space-y-3">
                        <div className="border border-slate-200 rounded-md p-3.5 space-y-1.5">
                          <div className="font-semibold text-slate-900">
                            1. Именование пунктов и единый стиль
                          </div>
                          {summary.navigationAudit.namingStyleMixed ? (
                            <p className="text-slate-600 leading-relaxed">
                              Сейчас персонализированы только {summary.navigationAudit.personalizedCount} пункта (
                              {summary.navigationAudit.items
                                .filter((i) => i.isPersonalized)
                                .map((i) => `«${i.text}»`)
                                .join(', ')}
                              ), а остальные {summary.navigationAudit.impersonalCount} обезличены. Приведите меню к единой логике Nethouse: либо обезличьте «Контакты Павла Самуты» → «Контакты» (оставив личный бренд в первом пункте «О Павле»), либо подпишите ключевые разделы в одном ключе.
                            </p>
                          ) : (
                            <p className="text-emerald-700">
                              Стиль именования пунктов навигации выдержан единообразно.
                            </p>
                          )}
                        </div>

                        <div className="border border-slate-200 rounded-md p-3.5 space-y-1.5">
                          <div className="font-semibold text-slate-900">
                            2. Позиция контактов относительно доказательств
                          </div>
                          {summary.navigationAudit.contactsBeforeEvidence ? (
                            <p className="text-red-700 leading-relaxed">
                              Пункт «Контакты» стоит на позиции #{summary.navigationAudit.contactsPosition} — раньше «Кейсов» и «Отзывов» (#{summary.navigationAudit.casesOrReviewsPosition}). При наличии телефона и мессенджеров в шапке сдвиньте «Контакты» ближе к концу меню после блока доказательств.
                            </p>
                          ) : (
                            <p className="text-slate-600 leading-relaxed">
                              В текущем живом меню «Контакты» находятся на позиции #{summary.navigationAudit.contactsPosition ?? '—'} — после «Кейсов» и «Отзывов» (#{summary.navigationAudit.casesOrReviewsPosition ?? '—'}). Учитывая, что телефон и Telegram/WhatsApp уже выведены в шапке, сам пункт «Контакты Павла Самуты» можно либо оставить перед «Документами», либо сократить текст до «Контакты».
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Services Title vs Menu Anchor + Slug Checks */}
                    {(summary.navigationAudit.slugMismatches.length > 0 ||
                      summary.navigationAudit.servicesLabelCheck) && (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <Link2 className="w-4 h-4 text-blue-700 shrink-0" />
                          <span>
                            3. Проверка соответствия URL-слага, заголовка и фактического содержимого
                          </span>
                        </div>

                        {summary.navigationAudit.servicesLabelCheck && (
                          <div className="border border-slate-200 rounded-md p-3.5 bg-white space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-slate-900">
                                «{summary.navigationAudit.servicesLabelCheck.menuLabel}» →{' '}
                                <code className="font-mono text-slate-700">/services</code>
                                <span className="text-slate-300 mx-1.5">·</span>
                                <span
                                  className={
                                    summary.navigationAudit.servicesLabelCheck.hasMismatch
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }
                                >
                                  {summary.navigationAudit.servicesLabelCheck.hasMismatch
                                    ? 'Формулировки меню и Title расходятся'
                                    : 'Согласовано'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onInspectUrl('https://pavelsamuta.com/services')}
                                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium shrink-0 cursor-pointer whitespace-nowrap"
                              >
                                Инспектор
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2 space-y-1 text-[11px]">
                              <div className="text-slate-800">
                                <span className="font-semibold text-slate-500">H1 / Меню:</span>{' '}
                                {summary.navigationAudit.servicesLabelCheck.pageH1}
                              </div>
                              <div className="text-slate-700">
                                <span className="font-semibold text-slate-500">Title:</span>{' '}
                                {summary.navigationAudit.servicesLabelCheck.pageTitle}
                              </div>
                            </div>
                            <p className="text-slate-700 leading-relaxed">
                              {summary.navigationAudit.servicesLabelCheck.recommendation}
                            </p>
                          </div>
                        )}

                        {summary.navigationAudit.slugMismatches.length > 0 && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {summary.navigationAudit.slugMismatches.map((mm) => {
                              const statusLabel =
                                mm.status === 'mismatch'
                                  ? 'Несоответствие'
                                  : mm.status === 'partial'
                                    ? 'Частичное совпадение'
                                    : mm.status === 'ok'
                                      ? 'Согласовано'
                                      : 'Не просканирована';
                              const statusClass =
                                mm.status === 'mismatch'
                                  ? 'text-red-600'
                                  : mm.status === 'partial'
                                    ? 'text-amber-700'
                                    : mm.status === 'ok'
                                      ? 'text-emerald-700'
                                      : 'text-slate-500';
                              const targetUrl = `https://pavelsamuta.com${mm.targetPath.startsWith('/') ? mm.targetPath : `/${mm.targetPath}`}`;

                              return (
                                <div
                                  key={`${mm.menuLabel}-${mm.targetPath}`}
                                  className="border border-slate-200 rounded-md p-3.5 bg-white space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-900">
                                        «{mm.menuLabel}» →{' '}
                                        <code className="font-mono text-slate-700">
                                          {mm.targetPath}
                                        </code>
                                      </div>
                                      <div className={`text-[11px] font-semibold mt-0.5 ${statusClass}`}>
                                        {statusLabel}
                                        {mm.pageWordCount !== undefined
                                          ? ` · ${mm.pageWordCount} сл.`
                                          : ''}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onInspectUrl(targetUrl)}
                                      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium shrink-0 cursor-pointer whitespace-nowrap"
                                    >
                                      Инспектор
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </div>

                                  {(mm.pageTitle || mm.pageH1) && (
                                    <div className="bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2 space-y-1 text-[11px]">
                                      {mm.pageH1 && (
                                        <div className="text-slate-800">
                                          <span className="font-semibold text-slate-500">H1:</span>{' '}
                                          {mm.pageH1}
                                        </div>
                                      )}
                                      {mm.pageTitle && (
                                        <div className="text-slate-700">
                                          <span className="font-semibold text-slate-500">Title:</span>{' '}
                                          {mm.pageTitle}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  <p className="text-slate-600 leading-relaxed">
                                    {mm.finding}
                                  </p>
                                  <p className="text-slate-900 font-medium leading-relaxed">
                                    Что сделать в Nethouse: {mm.recommendation}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Ready-to-Apply Menu Repackaging Plan ("Было -> Стало") */}
                    {summary.navigationAudit.repackagingPlan.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-semibold text-slate-900">
                          4. Готовая перепаковка меню (единый стиль и доказательства до контактов)
                        </div>
                        <div className="overflow-x-auto border border-slate-200 rounded-md">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                                <th className="py-2 px-3 w-12 text-center">№</th>
                                <th className="py-2 px-3">Стало (пункт)</th>
                                <th className="py-2 px-3">Было</th>
                                <th className="py-2 px-3">URL</th>
                                <th className="py-2 px-3">Размещение</th>
                                <th className="py-2 px-3">Обоснование для Nethouse</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 bg-white">
                              {summary.navigationAudit.repackagingPlan.map((row) => (
                                <tr key={row.newOrder} className="hover:bg-slate-50/70">
                                  <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-slate-700">
                                    0{row.newOrder}
                                  </td>
                                  <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                                    {row.proposedLabel}
                                  </td>
                                  <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                                    {row.currentLabel}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] text-blue-600 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onInspectUrl(
                                          `https://pavelsamuta.com${row.targetPath === '/' ? '' : row.targetPath}`,
                                        )
                                      }
                                      className="hover:text-blue-800 cursor-pointer"
                                    >
                                      {row.targetPath}
                                    </button>
                                  </td>
                                  <td className="py-2 px-3 text-[11px] font-medium whitespace-nowrap">
                                    <span
                                      className={
                                        row.placement === 'header'
                                          ? 'text-emerald-700'
                                          : 'text-slate-500'
                                      }
                                    >
                                      {row.placement === 'header'
                                        ? 'Верхнее меню'
                                        : 'Конец меню / Футер'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-slate-600">
                                    {row.rationale}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 9. Live Verification of Commercial, Trust & Open Graph Barriers */}
              {summary.commercialRiskSignals.length > 0 && (
                <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
                      <span className="text-xs font-bold text-slate-900">
                        9. Живая проверка коммерческих барьеров, контрагента, отзывов и Open Graph
                      </span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600">
                      Сигналов: {summary.commercialRiskSignals.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {summary.commercialRiskSignals.map((sig) => (
                      <div
                        key={sig.id}
                        className="px-4 py-3.5 flex flex-col md:flex-row md:items-start justify-between gap-3 text-xs hover:bg-slate-50/70"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {sig.severity === 'critical' ? (
                            <AlertOctagon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="font-semibold text-slate-900">
                              {sig.title}
                              <span className="text-slate-300 mx-1.5">·</span>
                              <span
                                className={
                                  sig.severity === 'critical'
                                    ? 'text-red-600'
                                    : 'text-amber-700'
                                }
                              >
                                {sig.severity === 'critical' ? 'Критично' : 'Усилить'}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              Факт по живому HTML: {sig.observedFact}
                            </p>
                            <p className="text-slate-900 font-medium leading-relaxed">
                              Что сделать: {sig.fixAction}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectUrl(sig.targetUrl)}
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium shrink-0 cursor-pointer whitespace-nowrap pl-6 md:pl-0"
                        >
                          Инспектор
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 10. Conversion Block Audit for /services/... & 4-Group Nethouse Templates */}
              <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">
                      10. Протокол конверсии на страницах /services/ (Вход → Выход → Фильтр → Форма)
                    </span>
                  </div>
                  {summary.serviceProtocolRows.length > 0 && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 flex flex-wrap items-center gap-x-2">
                      <span>Услуг проверено: {summary.serviceProtocolRows.length}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-red-600 font-semibold">
                        Уводят CTA на /contacts (0 форм):{' '}
                        {
                          summary.serviceProtocolRows.filter(
                            (r) => r.redirectsToContactsFormless,
                          ).length
                        }
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-5 text-xs">
                  {summary.serviceProtocolRows.length > 0 ? (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                            <th className="py-2 px-3">Страница услуги</th>
                            <th className="py-2 px-3 text-center whitespace-nowrap">Вход</th>
                            <th className="py-2 px-3 text-center whitespace-nowrap">Выход</th>
                            <th className="py-2 px-3 text-center whitespace-nowrap">Фильтр</th>
                            <th className="py-2 px-3 text-center whitespace-nowrap">Форма / CTA</th>
                            <th className="py-2 px-3">Что добавить / исправить</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {summary.serviceProtocolRows.map((row) => (
                            <tr key={row.url} className="hover:bg-slate-50/70">
                              <td className="py-2 px-3 min-w-[200px]">
                                <button
                                  type="button"
                                  onClick={() => onInspectUrl(row.url)}
                                  className="font-mono text-[11px] text-blue-600 hover:text-blue-800 text-left cursor-pointer block truncate max-w-[260px]"
                                  title={row.title}
                                >
                                  {row.path.replace('/services/', '')}
                                </button>
                                <span className="text-[11px] text-slate-500">
                                  {row.groupLabel}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center font-semibold">
                                <span
                                  className={
                                    row.hasInputChecklist
                                      ? 'text-emerald-700'
                                      : 'text-red-600'
                                  }
                                >
                                  {row.hasInputChecklist ? 'Да' : 'Нет'}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center font-semibold">
                                <span
                                  className={
                                    row.hasOutputArtifact
                                      ? 'text-emerald-700'
                                      : 'text-red-600'
                                  }
                                >
                                  {row.hasOutputArtifact ? 'Да' : 'Нет'}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center font-semibold">
                                <span
                                  className={
                                    row.hasExclusionFilter
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }
                                >
                                  {row.hasExclusionFilter ? 'Да' : 'Слабо'}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center font-semibold whitespace-nowrap">
                                {row.redirectsToContactsFormless ? (
                                  <span className="text-red-600">→ /contacts</span>
                                ) : row.hasFileFormOnPage ? (
                                  <span className="text-emerald-700">На стр.</span>
                                ) : (
                                  <span className="text-red-600">Нет</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-700 leading-relaxed">
                                {row.missingSummary}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-slate-600">
                      Просканируйте страницы раздела «Услуги» (`/services/...`), чтобы увидеть авто-диагностику 4 элементов протокола по каждой карточке услуги.
                    </div>
                  )}

                  {/* 4-Group Ready-to-Use Nethouse Blueprint */}
                  {summary.serviceGroupBlueprints.length > 0 && activeBlueprint && (
                    <div className="border border-slate-200 rounded-md overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          Готовый шаблон блока конверсии по 4 группам услуг (для Nethouse)
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyBlueprint}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-[11px] font-semibold text-slate-800 cursor-pointer whitespace-nowrap self-start lg:self-auto"
                        >
                          {copiedBlueprintId === activeBlueprint.groupId ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Скопировано для Nethouse
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-600" />
                              Скопировать шаблон группы
                            </>
                          )}
                        </button>
                      </div>

                      <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex flex-wrap gap-1.5">
                        {summary.serviceGroupBlueprints.map((bp, idx) => {
                          const isSelected = bp.groupId === activeBlueprint.groupId;
                          return (
                            <button
                              key={bp.groupId}
                              type="button"
                              onClick={() => setActiveGroupId(bp.groupId)}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              Группа 0{idx + 1} ({bp.servicePaths.length} стр.)
                            </button>
                          );
                        })}
                      </div>

                      <div className="p-4 space-y-3 bg-white">
                        <div>
                          <div className="font-bold text-slate-900">
                            {activeBlueprint.groupTitle}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                            {activeBlueprint.servicePaths.map((sp) => (
                              <span key={sp}>{sp}</span>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="border border-slate-200 rounded p-3 bg-slate-50/50 space-y-1.5">
                            <div className="font-semibold text-slate-900">
                              1. Чек-лист «Что прислать на старте»
                            </div>
                            <ul className="space-y-1 text-slate-700 list-disc pl-4">
                              {activeBlueprint.sendChecklist.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="border border-slate-200 rounded p-3 bg-slate-50/50 space-y-1.5">
                            <div className="font-semibold text-slate-900">
                              2. Фиксация «Что на выходе»
                            </div>
                            <ul className="space-y-1 text-slate-700 list-disc pl-4">
                              {activeBlueprint.outputDeliverables.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="border border-slate-200 rounded p-3 bg-amber-50/30 space-y-1">
                          <div className="font-semibold text-slate-900">
                            3. Условия запуска и фильтр от мусорных заявок
                          </div>
                          <p className="text-slate-700 leading-relaxed">
                            {activeBlueprint.launchAndFilter}
                          </p>
                        </div>

                        <div className="border border-slate-200 rounded p-3 bg-emerald-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-900">
                              4. Прямой переход к действию (без увода на /contacts)
                            </div>
                            <div className="text-slate-700 mt-0.5">
                              Якорная кнопка:{' '}
                              <span className="font-semibold text-slate-900">
                                {activeBlueprint.ctaAnchorText}
                              </span>{' '}
                              <code className="font-mono text-[11px] text-blue-700">
                                #application-form-52
                              </code>{' '}
                              + Telegram / WhatsApp / order@pavelsamuta.com
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Mode B: Standard 3-Pillar Technical/Conversion Checklist Rows */
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
              {visibleChecks.map((chk) => {
                const affectedCount = chk.affectedPages.length;
                const isExpanded = expandedCheckId === chk.id;
                const hasIssues = affectedCount > 0;

                return (
                  <div key={chk.id} className="bg-white">
                    <div className="px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                      <div className="flex items-start gap-3 min-w-0">
                        {!hasIssues ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                        ) : chk.priority === 'high' ? (
                          <AlertOctagon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-slate-900">
                              {chk.title}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span
                              className={`text-xs font-mono tabular-nums font-medium ${scoreColor(
                                chk.passRatePct,
                              )}`}
                            >
                              {chk.passedCount} / {chk.totalChecked} стр. ОК ({chk.passRatePct}%)
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {chk.description}
                          </p>
                          {hasIssues && (
                            <p className="text-xs text-slate-800 font-medium">
                              Что делать (Nethouse): {chk.fixRecommendation}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="pl-7 md:pl-0 shrink-0">
                        {hasIssues ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCheckId(isExpanded ? null : chk.id)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Проблемных URL: {affectedCount}
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-emerald-700 px-2 py-1 whitespace-nowrap">
                            Пройдено полностью
                          </span>
                        )}
                      </div>
                    </div>

                    {isExpanded && hasIssues && (
                      <div className="px-4 pb-3.5 pt-1 pl-11 bg-slate-50/40">
                        <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-200 max-h-56 overflow-y-auto">
                          {chk.affectedPages.slice(0, 20).map((ap) => (
                            <button
                              key={ap.url}
                              type="button"
                              onClick={() => onInspectUrl(ap.url)}
                              className="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-slate-800 truncate">
                                    {ap.path}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-[11px] text-slate-500 shrink-0">
                                    {SECTION_LABELS[ap.section]}
                                  </span>
                                </div>
                                <div className="text-[11px] text-red-700 truncate">
                                  {ap.reason}
                                </div>
                              </div>
                              <span className="text-blue-600 font-medium shrink-0 inline-flex items-center gap-1 whitespace-nowrap">
                                Инспектор
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            </button>
                          ))}
                          {affectedCount > 20 && (
                            <div className="px-3 py-2 text-[11px] text-slate-500 text-center">
                              Показаны первые 20 из {affectedCount} страниц
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Priority Action Matrix (Steps 1-6) */}
          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Приоритет действий для pavelsamuta.com
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Главная рабочая гипотеза: сайту нужно не больше заявлений о компетентности, а более короткая связь между проблемой предприятия, вашей инженерной ответственностью и проверяемым результатом.
              </p>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-2.5 px-3 w-20 text-center">Очерёдность</th>
                    <th className="py-2.5 px-4">Что сделать</th>
                    <th className="py-2.5 px-4">Что хотим проверить</th>
                    <th className="py-2.5 px-4">Текущий сигнал по скану</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.actionPriorityMatrix.map((step) => (
                    <tr key={step.order} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-900">
                        {step.order}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {step.action}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {step.verificationGoal}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">
                        {step.currentSignal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
