import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { SECTION_LABELS } from '../data/targetUrls.ts';
import type { AiSiteAudit, PageAuditResult, PageSection } from '../types/audit.ts';
import {
  auditUrlSlugs,
  computeBusinessAuditFramework,
  findCannibalizationPairs,
  findDuplicates,
} from '../utils/auditAnalytics.ts';

interface AiStrategyViewProps {
  pages: PageAuditResult[];
  inboundMap: Map<string, string[]>;
  siteAudit: AiSiteAudit | null;
  onSaveSiteAudit: (audit: AiSiteAudit) => void;
  onInspectUrl?: (url: string) => void;
}

interface PriorityTaskState {
  done: boolean;
  completedAt?: string;
  note?: string;
  subSteps?: Record<number, boolean>;
}

interface PriorityPlanItem {
  id: string;
  order: number;
  title: string;
  pillarLabel: string;
  verificationGoal: string;
  actionDetail: string;
  checklistSteps: string[];
  nethousePath: string;
  liveSignal?: string;
  inspectTargetUrl?: string;
}

const PRIORITY_TASKS_STORAGE_KEY = 'pavelsamuta_strategy_priority_tasks_v1';
const CASE_FACTS_STORAGE_KEY = 'pavelsamuta_strategy_case_facts_v1';

export type FactDataType = 'measured' | 'estimate' | 'mixed' | 'scenario';

export interface StrategyCaseFactRow {
  id: string;
  caseTitle: string;
  claim: string;
  dataType: FactDataType;
  source: string;
  date: string;
  targetUrl: string;
  discrepancyNote?: string;
}

const FACT_DATA_TYPE_LABELS: Record<FactDataType, string> = {
  measured: 'Измерено',
  estimate: 'Оценка',
  mixed: 'Измерено + Оценка',
  scenario: 'Расчётный сценарий',
};

const DEFAULT_CASE_FACTS: StrategyCaseFactRow[] = [
  {
    id: 'dc36',
    caseTitle: 'DC36 (листовой корпус 900 ВА)',
    claim:
      'Габариты 515 × 245 × 177,5 мм; число деталей снижено с 12–18 до 8–12 (−25–40%), сварка −30–50%; снижение себестоимости на 20–35% и цикла на ~15% (2,5–4 ч → 2–3,2 ч).',
    dataType: 'mixed',
    source:
      'Сборочный чертёж и спецификация DC36 («до / после» по деталям, швам и нормо-часам) + оговорка про партийность.',
    date: 'Уточнить по штампу КД',
    targetUrl: 'https://pavelsamuta.com/photoalbums',
    discrepancyNote:
      'На сайте расходятся: Главная (−35% / −15%), /photoalbums (−25–40% деталей / до 20–35% себест.), Гайд 2 (−20%).',
  },
  {
    id: 'kompressor',
    caseTitle: 'Винтовой компрессор (роторы 4/6)',
    claim:
      'Разработана пара КД Д309.001 и Д309.002 (Ø309 мм, L=513 мм, 229,69 + 184,31 кг, сталь 45) за 15 рабочих дней; совокупный эффект ~57 млн ₽ при допущении простоя 350 000 ₽/сут.',
    dataType: 'scenario',
    source:
      'Чертежи Д309.001 / Д309.002 + договор/акт на 15 раб. дней + расчётная модель простоя 350 000 ₽/сут (5 недель vs 6 мес.).',
    date: 'Уточнить по Д309.001',
    targetUrl: 'https://pavelsamuta.com/photoalbums',
    discrepancyNote:
      '57 млн ₽ — расчётный сценарий простоя; необходимо явно отделить от фактических параметров КД.',
  },
  {
    id: 'antineya',
    caseTitle: '«Антинея Форм» (шестерни редуктора)',
    claim:
      'Разработана КД заменяемых шестерён и организовано изготовление в Минске вместо импортного редуктора в сборе (связать с примером комплекта ~$500 и ресурса 2,5× при наличии подтверждения).',
    dataType: 'estimate',
    source:
      'Интервью журналу RUБЕЖ + коммерческий расчёт стоимости ($500 vs $2500) и акт/отзыв по ресурсу 2,5×.',
    date: '07.04.2025',
    targetUrl: 'https://pavelsamuta.com/services/revers-inzhiniring',
    discrepancyNote:
      'На странице услуги кейс без цифр, а на главной пример $500 / 2,5× не привязан к названию заказчика.',
  },
  {
    id: 'zhodino',
    caseTitle: 'Жодинская ТЭЦ (котёл Е-60-9,5-510ДФТ)',
    claim:
      'Личный вклад: техник-конструктор в команде БЭМЗ (топливоподача, теплообмен, золоудаление, оснастка: подготовка −20%, ремонтопригодность +15%); эффект всего проекта ТЭЦ — $4,7 млн.',
    dataType: 'mixed',
    source:
      'Паспорт проекта реконструкции Жодинской ТЭЦ (60 т/ч) за 2015 г. + перечень узлов и оснастки в зоне личной ответственности.',
    date: '2015 год',
    targetUrl: 'https://pavelsamuta.com/photoalbums',
    discrepancyNote:
      'Важно разделять на всех страницах: $4,7 млн — эффект проекта ТЭЦ целиком, а не единоличный результат.',
  },
];

function loadSavedCaseFacts(): StrategyCaseFactRow[] {
  try {
    const raw = localStorage.getItem(CASE_FACTS_STORAGE_KEY);
    if (!raw) return DEFAULT_CASE_FACTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as StrategyCaseFactRow[];
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_CASE_FACTS;
}

function loadSavedTaskStates(): Record<string, PriorityTaskState> {
  try {
    const raw = localStorage.getItem(PRIORITY_TASKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, PriorityTaskState>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AiStrategyView({
  pages,
  inboundMap,
  siteAudit,
  onSaveSiteAudit,
  onInspectUrl,
}: AiStrategyViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [taskStates, setTaskStates] = useState<Record<string, PriorityTaskState>>(
    () => loadSavedTaskStates(),
  );
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>('step-1-hero');

  const [caseFacts, setCaseFacts] = useState<StrategyCaseFactRow[]>(() =>
    loadSavedCaseFacts(),
  );
  const [factsTypeFilter, setFactsTypeFilter] = useState<'all' | FactDataType>('all');
  const [editingFactId, setEditingFactId] = useState<string | null>(null);
  const [factDraft, setFactDraft] = useState<StrategyCaseFactRow | null>(null);
  const [copiedFactsTable, setCopiedFactsTable] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(PRIORITY_TASKS_STORAGE_KEY, JSON.stringify(taskStates));
    } catch {
      // Ignore storage quota errors
    }
  }, [taskStates]);

  useEffect(() => {
    try {
      localStorage.setItem(CASE_FACTS_STORAGE_KEY, JSON.stringify(caseFacts));
    } catch {
      // Ignore storage quota errors
    }
  }, [caseFacts]);

  const scanned = pages.filter((p) => p.status === 'done');
  const frameworkSummary = useMemo(
    () => computeBusinessAuditFramework(pages),
    [pages],
  );

  const priorityPlanItems = useMemo<PriorityPlanItem[]>(() => {
    const coreHomepage =
      scanned.find((p) => p.path === '/' || p.path === '') ?? scanned[0];
    const signals = frameworkSummary.actionPriorityMatrix;
    const uploadIssuePage = scanned.find(
      (p) => p.hasUploadLimitationNotice || ((p.formsCount ?? 0) > 0 && p.hasFileUploadInput === false),
    );
    const serviceOrEntryUrl =
      frameworkSummary.entryScenarios.find((e) => e.matchedPages.length > 0)?.matchedPages[0]
        ?.url ?? coreHomepage?.url;
    const pdfIssueUrl =
      frameworkSummary.technicalPdfFilesDetected.length > 0
        ? scanned.find(
            (p) => p.path === frameworkSummary.technicalPdfFilesDetected[0].pagePath,
          )?.url ?? coreHomepage?.url
        : coreHomepage?.url;

    return [
      {
        id: 'step-1-hero',
        order: 1,
        title: 'Уточнить первый экран и границы ответственности',
        pillarLabel: 'Позиционирование и оффер',
        verificationGoal:
          'Понимает ли нужный заказчик, с какой задачей к вам обращаться',
        actionDetail:
          'Заменить узкий заголовок «Реверс-инжиниринг деталей и разработка КД в СНГ» на проблемно-результатный («От производственной проблемы — к решению, которое можно изготовить и повторить»), поставить кнопку «Передать задачу на предварительный разбор» и явно обозначить границы ответственности и критерии приёмки.',
        checklistSteps: [
          'Обновить H1 и подзаголовок первого экрана под производственную проблему и воспроизводимый результат',
          'Добавить под кнопкой пояснение: «Можно начать с фотографии, чертежа или описания проблемы. Готовое ТЗ не обязательно»',
          'Зафиксировать границы обещания «до результата»: какой результат согласован, как принимается и за какие этапы отвечаете вы',
        ],
        nethousePath: 'Редактор 2.0 → Первый экран главной (H1 и лид-форма)',
        liveSignal: signals[0]?.currentSignal,
        inspectTargetUrl: coreHomepage?.url,
      },
      {
        id: 'step-2-cases',
        order: 2,
        title: 'Раскрыть два-три существующих кейса (по 6 блокам)',
        pillarLabel: 'Доказательства и доверие',
        verificationGoal:
          'Достаточно ли оснований доверить вам технически и экономически значимую задачу',
        actionDetail:
          'Не добавлять новые цифры, а раскрыть уже заявленные на сайте результаты (-35% себестоимости корпуса, -15% цикла, комплект шестерён ~$500 с ресурсом 2,5x, эффект для Жодинской ТЭЦ ~$4,7 млн) по единой схеме: Исходная ситуация → Ограничение → Ваша роль → Инженерное изменение → Проверка → Экономический результат.',
        checklistSteps: [
          'Для $4,7 млн на Жодинской ТЭЦ явно разделить фактическую экономию, предотвращённые потери и расчётный эффект',
          'Для ресурса шестерён «в 2,5 раза» указать подтверждение: эксплуатация, испытания или расчёт',
          'Оформить 2–3 карточки кейсов на главной со структурой из 6 блоков и базой сравнения',
        ],
        nethousePath: 'Редактирование сайта → Главная / Каталог услуг / Фотогалерея',
        liveSignal: signals[1]?.currentSignal,
        inspectTargetUrl: coreHomepage?.url,
      },
      {
        id: 'step-3-sequence',
        order: 3,
        title: 'Убрать повторы и выстроить 8-шаговую последовательность блоков',
        pillarLabel: 'Структура и передача внутри завода',
        verificationGoal:
          'Можно ли быстро понять предложение и передать его коллеге',
        actionDetail:
          'Сократить главную за счёт повторяющихся объяснений полного цикла и обращения «без ТЗ», перенести сокращённый блок «Чертёж — не продукт» вплотную к кейсам, выстроить 8 логических блоков и заменить технические имена PDF (например, MediaKit_Pavel_Samuta_2026_10_pages.pdf) на понятные без открытия.',
        checklistSteps: [
          'Удалить дублирующиеся абзацы о цикле работ и свести страницу к 8-шаговой последовательности',
          'Сократить «Чертёж — не продукт» до 2–3 абзацев и поставить сразу после/рядом с кейсами',
          'Подготовить 5 материалов для внутренней передачи (инженер → техдиректор → руководитель) и переименовать PDF-файлы',
        ],
        nethousePath: 'Редактор 2.0 / Доставка и текстовые страницы (Документы)',
        liveSignal: signals[2]?.currentSignal,
        inspectTargetUrl: pdfIssueUrl,
      },
      {
        id: 'step-4-landings',
        order: 4,
        title: 'Проверить посадочные страницы отдельных услуг (5 входов)',
        pillarLabel: 'Поиск, реклама и соцсети',
        verificationGoal:
          'Совпадает ли содержание страницы с конкретным запросом посетителя',
        actionDetail:
          'Согласовать отдельные посадочные страницы под 5 ключевых входов: реверс-инжиниринг, разработка КД, импортозамещение узла, технический аудит / приёмка FAT и переход из публикаций в соцсетях — со своим составом работ, ограничениями, Title/Description и целевым действием.',
        checklistSteps: [
          'Проверить совпадение обещания рекламного объявления/поиска с контентом и CTA каждой посадочной',
          'Заполнить уникальные Title, Description и H1 в SEO-настройках Nethouse для всех ключевых услуг',
          'Увязать статьи/кейсы из LinkedIn и Telegram с профильными страницами задач',
        ],
        nethousePath: 'Каталог товаров и услуги / Статьи / SEO-настройки',
        liveSignal: signals[3]?.currentSignal,
        inspectTargetUrl: serviceOrEntryUrl,
      },
      {
        id: 'step-5-tech-forms',
        order: 5,
        title: 'Протестировать формы, мобильную версию и измерение обращений',
        pillarLabel: 'Техника, UX и аналитика',
        verificationGoal:
          'Нет ли технических потерь и можно ли оценивать изменения',
        actionDetail:
          'Отдельно провести полевое тестирование: скорость и Core Web Vitals (PageSpeed Insights), кликабельность на смартфоне, доставку заявок с форм, прикрепление фото/STEP-файла (устранение барьера «вложения не загружаются»), превью Open Graph в Telegram/WhatsApp и фиксацию целей в Яндекс Метрике (Вебвизор).',
        checklistSteps: [
          'Проверить реальную отправку формы, прикрепление фото детали / STEP-файла и получение уведомлений',
          'Пройти все ключевые страницы со смартфона и проверить Core Web Vitals + Open Graph превью в мессенджерах',
          'Настроить цели на отправку форм и клики по мессенджерам/телефону в Яндекс Метрике',
        ],
        nethousePath: 'Лид-форма / Дизайн сайта / Виджеты и приложения (Метрика)',
        liveSignal: signals[4]?.currentSignal,
        inspectTargetUrl: uploadIssuePage?.url ?? coreHomepage?.url,
      },
      {
        id: 'step-6-acquisition',
        order: 6,
        title: 'Тестировать продвижение по отдельным сценариям',
        pillarLabel: 'Квалифицированный спрос',
        verificationGoal: 'Какие обращения превращаются в подходящие проекты',
        actionDetail:
          'После готовности шагов 1–5 запускать контекстную, таргетированную рекламу и экспертные разборы не на общий универсальный первый экран, а точечно на согласованные посадочные страницы, оценивая конверсию в квалифицированные производственные проекты.',
        checklistSteps: [
          'Развести рекламные кампании по узким болям (простой линии, импортозамещение, разработка КД, технадзор)',
          'Разметить UTM-метками переходы из рекламы, LinkedIn, Telegram и документов для передачи внутри предприятий',
          'Зафиксировать по итогам тестового периода долю целевых обращений с фото/КД по каждому сценарию',
        ],
        nethousePath: 'Статистика / UTM-разметка / Аналитика обращений',
        liveSignal: signals[5]?.currentSignal,
        inspectTargetUrl: coreHomepage?.url,
      },
    ];
  }, [scanned, frameworkSummary]);

  const completedCount = useMemo(
    () => priorityPlanItems.filter((item) => taskStates[item.id]?.done).length,
    [priorityPlanItems, taskStates],
  );
  const progressPct = Math.round((completedCount / priorityPlanItems.length) * 100);

  const visibleTasks = useMemo(() => {
    return priorityPlanItems.filter((item) => {
      const isDone = Boolean(taskStates[item.id]?.done);
      if (taskFilter === 'done') return isDone;
      if (taskFilter === 'pending') return !isDone;
      return true;
    });
  }, [priorityPlanItems, taskStates, taskFilter]);

  const toggleTaskDone = (id: string) => {
    setTaskStates((prev) => {
      const current = prev[id];
      const nextDone = !current?.done;
      return {
        ...prev,
        [id]: {
          ...current,
          done: nextDone,
          completedAt: nextDone ? new Date().toISOString() : undefined,
        },
      };
    });
  };

  const toggleSubStep = (taskId: string, stepIdx: number) => {
    setTaskStates((prev) => {
      const current = prev[taskId] ?? { done: false };
      const currentSubs = current.subSteps ?? {};
      const nextSubs = {
        ...currentSubs,
        [stepIdx]: !currentSubs[stepIdx],
      };
      return {
        ...prev,
        [taskId]: {
          ...current,
          subSteps: nextSubs,
        },
      };
    });
  };

  const updateTaskNote = (id: string, note: string) => {
    setTaskStates((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        done: Boolean(prev[id]?.done),
        completedAt: prev[id]?.completedAt,
        note,
      },
    }));
  };

  const resetAllTasks = () => {
    setTaskStates({});
  };

  const visibleCaseFacts = useMemo(() => {
    if (factsTypeFilter === 'all') return caseFacts;
    return caseFacts.filter((f) => f.dataType === factsTypeFilter);
  }, [caseFacts, factsTypeFilter]);

  const startEditFact = (row: StrategyCaseFactRow) => {
    setEditingFactId(row.id);
    setFactDraft({ ...row });
  };

  const cancelEditFact = () => {
    setEditingFactId(null);
    setFactDraft(null);
  };

  const saveEditFact = () => {
    if (!factDraft) return;
    setCaseFacts((prev) =>
      prev.map((row) => (row.id === factDraft.id ? { ...factDraft } : row)),
    );
    setEditingFactId(null);
    setFactDraft(null);
  };

  const quickChangeFactType = (id: string, dataType: FactDataType) => {
    setCaseFacts((prev) =>
      prev.map((row) => (row.id === id ? { ...row, dataType } : row)),
    );
    if (factDraft && factDraft.id === id) {
      setFactDraft({ ...factDraft, dataType });
    }
  };

  const resetCaseFactsToDefault = () => {
    setCaseFacts(DEFAULT_CASE_FACTS);
    setEditingFactId(null);
    setFactDraft(null);
  };

  const handleCopyFactsMarkdown = async () => {
    const header =
      '| Кейс | Утверждение | Тип данных | Источник | Дата |\n|---|---|---|---|---|';
    const body = caseFacts
      .map(
        (r) =>
          `| ${r.caseTitle} | ${r.claim.replace(/\|/g, '/')} | ${FACT_DATA_TYPE_LABELS[r.dataType]} | ${r.source.replace(/\|/g, '/')} | ${r.date} |`,
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopiedFactsTable(true);
      window.setTimeout(() => setCopiedFactsTable(false), 2000);
    } catch {
      // Ignore clipboard failure in sandboxed context
    }
  };

  const handleGenerateSiteAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const sections: PageSection[] = ['core', 'services', 'articles', 'photoalbums'];
      const sectionBreakdown = sections.map((sec) => {
        const list = scanned.filter((p) => p.section === sec);
        return {
          section: SECTION_LABELS[sec],
          totalUrls: pages.filter((p) => p.section === sec).length,
          scannedUrls: list.length,
          avgWords:
            list.length > 0
              ? Math.round(
                  list.reduce((s, p) => s + (p.wordCount ?? 0), 0) / list.length,
                )
              : 0,
          missingDescCount: list.filter((p) => !p.description).length,
          missingSchemaCount: list.filter(
            (p) => (p.schemaTypes?.length ?? 0) === 0,
          ).length,
          noCtaCount: list.filter(
            (p) => (p.ctaCount ?? 0) === 0 && (p.formsCount ?? 0) === 0,
          ).length,
        };
      });

      const pageSnapshots = scanned.map((p) => ({
        path: p.path,
        section: p.section,
        httpStatus: p.httpStatus,
        words: p.wordCount,
        title: p.title,
        descLen: p.descriptionLength,
        h1: p.h1List?.[0],
        inboundLinks: inboundMap.get(p.url)?.length ?? 0,
        outboundInternalLinks: p.internalLinksCount ?? 0,
        forms: p.formsCount ?? 0,
        ctas: p.ctaCount ?? 0,
        imagesMissingAlt: p.imagesMissingAlt ?? 0,
        issues: (p.issues ?? [])
          .filter((i) => i.severity !== 'info')
          .map((i) => i.title),
      }));

      const summary = {
        domain: 'pavelsamuta.com',
        totalUrls: pages.length,
        scannedUrls: scanned.length,
        sectionBreakdown,
        duplicates: findDuplicates(pages),
        cannibalizationTop: findCannibalizationPairs(pages).slice(0, 12),
        slugIssues: auditUrlSlugs(pages),
        pages: pageSnapshots,
      };

      const response = await fetch('/api/audit/ai-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось сформировать стратегический отчет');
      }
      onSaveSiteAudit(data.siteAudit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка при обращении к серверу');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            pavelsamuta.com · Приоритетный план внедрения и AI-стратегия ({scanned.length} из {pages.length} стр.)
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1 text-balance">
            Стратегический план развития сайта и контента
          </h1>
        </div>

        <button
          type="button"
          onClick={handleGenerateSiteAudit}
          disabled={loading || scanned.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-45 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Формирование стратегии...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              {siteAudit ? 'Пересчитать стратегию' : 'Сформировать AI-стратегию'}
            </>
          )}
        </button>
      </div>

      {/* Interactive 6-Step Priority Action Plan */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-blue-50 text-blue-700 shrink-0 mt-0.5">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Интерактивный приоритетный план действий (6 шагов)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Последовательность доработки pavelsamuta.com: от первого экрана и раскрытия кейсов к тестированию форм и продвижения
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-xs font-mono tabular-nums text-slate-700">
              Выполнено:{' '}
              <strong
                className={
                  progressPct === 100 ? 'text-emerald-700' : 'text-slate-900'
                }
              >
                {completedCount} / {priorityPlanItems.length}
              </strong>{' '}
              ({progressPct}%)
            </div>
            <div className="w-28 h-2 bg-slate-100 rounded-xs overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  progressPct === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Filter & Reset Strip */}
        <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: `Все (${priorityPlanItems.length})` },
                {
                  id: 'pending',
                  label: `В работе (${priorityPlanItems.length - completedCount})`,
                },
                { id: 'done', label: `Выполнено (${completedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTaskFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  taskFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={resetAllTasks}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить отметки
            </button>
          )}
        </div>

        {visibleTasks.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {taskFilter === 'done'
              ? 'Пока ни одна задача из плана не отмечена как выполненная.'
              : 'Все 6 приоритетных задач отмечены как выполненные.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleTasks.map((item) => {
              const state = taskStates[item.id];
              const isDone = Boolean(state?.done);
              const isExpanded = expandedTaskId === item.id;
              const dateLabel = formatShortDate(state?.completedAt);

              return (
                <div
                  key={item.id}
                  className={`transition-colors ${
                    isDone ? 'bg-slate-50/60' : 'bg-white'
                  }`}
                >
                  <div className="px-5 py-4 flex items-start gap-3.5">
                    {/* Visual Native Checkbox Toggle */}
                    <label className="relative mt-0.5 flex items-center justify-center shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggleTaskDone(item.id)}
                        aria-label={`Отметить выполнение: ${item.title}`}
                        className="peer sr-only"
                      />
                      <span
                        className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-1 ${
                          isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-slate-400 hover:border-blue-600 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                      </span>
                    </label>

                    {/* Content */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">
                            0{item.order}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleTaskDone(item.id)}
                            className={`text-left text-sm font-semibold cursor-pointer transition-colors ${
                              isDone
                                ? 'line-through text-slate-500'
                                : 'text-slate-900 hover:text-blue-700'
                            }`}
                          >
                            {item.title}
                          </button>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs text-slate-500">
                            {item.pillarLabel}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-mono tabular-nums text-slate-500">
                            подшагов:{' '}
                            {
                              item.checklistSteps.filter((_, sIdx) =>
                                Boolean(state?.subSteps?.[sIdx]),
                              ).length
                            }
                            /{item.checklistSteps.length}
                          </span>
                          {isDone && dateLabel && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-xs font-mono tabular-nums text-emerald-700 font-medium">
                                Выполнено {dateLabel}
                              </span>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTaskId(isExpanded ? null : item.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer shrink-0 whitespace-nowrap self-start sm:self-auto"
                        >
                          {isExpanded ? 'Свернуть' : 'Чек-лист и детали'}
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="text-xs text-slate-700">
                        <span className="font-semibold text-slate-800">
                          Что проверяем:
                        </span>{' '}
                        {item.verificationGoal}
                      </div>

                      {item.liveSignal && (
                        <div className="text-[11px] font-mono text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>Сигнал по текущему скану: {item.liveSignal}</span>
                          {item.inspectTargetUrl && onInspectUrl && (
                            <>
                              <span className="text-slate-300">·</span>
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectUrl(item.inspectTargetUrl!)
                                }
                                className="inline-flex items-center gap-1 font-sans font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                              >
                                Открыть в инспекторе
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {isExpanded && (
                        <div className="pt-2.5 mt-2 border-t border-slate-200/80 space-y-3">
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {item.actionDetail}
                          </p>

                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-slate-700">
                              Контрольные действия:
                            </div>
                            <ul className="space-y-1.5 text-xs text-slate-700">
                              {item.checklistSteps.map((step, sIdx) => {
                                const subDone = Boolean(state?.subSteps?.[sIdx]);
                                return (
                                  <li key={step}>
                                    <label className="flex items-start gap-2.5 cursor-pointer group">
                                      <input
                                        type="checkbox"
                                        checked={subDone}
                                        onChange={() =>
                                          toggleSubStep(item.id, sIdx)
                                        }
                                        className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-blue-600 accent-blue-600 cursor-pointer shrink-0"
                                      />
                                      <span
                                        className={
                                          subDone
                                            ? 'line-through text-slate-400'
                                            : 'text-slate-700 group-hover:text-slate-900'
                                        }
                                      >
                                        {step}
                                      </span>
                                    </label>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-mono">
                              Раздел Nethouse: {item.nethousePath}
                            </span>
                          </div>

                          <div>
                            <label
                              htmlFor={`note-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 mb-1"
                            >
                              Заметка по внедрению (сохраняется автоматически)
                            </label>
                            <input
                              id={`note-${item.id}`}
                              type="text"
                              value={state?.note ?? ''}
                              onChange={(e) =>
                                updateTaskNote(item.id, e.target.value)
                              }
                              placeholder="Например: согласовали новый H1, ждём замеров с Метрики..."
                              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Interactive Editable 4-Case Facts Verification Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-slate-100 text-slate-800 shrink-0 mt-0.5">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Интерактивная таблица фактов по кейсам (DC36, компрессор, Антинея, Жодино)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Единый эталон цифр для синхронизации главной, /photoalbums, /comment и страниц услуг · правки сохраняются в браузере
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyFactsMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedFactsTable ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Таблица скопирована
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Копировать Markdown
                </>
              )}
            </button>
            <button
              type="button"
              onClick={resetCaseFactsToDefault}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить к эталону
            </button>
          </div>
        </div>

        {/* Filter Bar by Data Type */}
        <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: `Все кейсы (${caseFacts.length})` },
                { id: 'measured', label: 'Измерено' },
                { id: 'mixed', label: 'Измерено + Оценка' },
                { id: 'estimate', label: 'Оценка' },
                { id: 'scenario', label: 'Расчётный сценарий' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFactsTypeFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  factsTypeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-500">
            Нажмите «Изменить» в строке, чтобы скорректировать утверждение, тип данных, документ-источник или дату
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                <th className="py-2.5 px-4 w-44">Кейс</th>
                <th className="py-2.5 px-3 min-w-[240px]">Утверждение</th>
                <th className="py-2.5 px-3 w-48">Тип данных (измерено / оценка)</th>
                <th className="py-2.5 px-3 min-w-[200px]">Источник</th>
                <th className="py-2.5 px-3 w-40">Дата</th>
                <th className="py-2.5 px-4 w-36 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {visibleCaseFacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                    Нет кейсов с выбранным типом данных.
                  </td>
                </tr>
              ) : (
                visibleCaseFacts.map((row) => {
                  const isEditing = editingFactId === row.id && factDraft !== null;
                  const livePagesCount =
                    frameworkSummary.caseFactsRegistry.find((c) => c.caseId === row.id)
                      ?.detectedOnLivePages.length ?? 0;

                  const typeColorClass =
                    row.dataType === 'measured'
                      ? 'text-emerald-700'
                      : row.dataType === 'mixed'
                        ? 'text-blue-700'
                        : row.dataType === 'estimate'
                          ? 'text-amber-700'
                          : 'text-red-700';

                  return (
                    <tr
                      key={row.id}
                      className={`align-top transition-colors ${
                        isEditing ? 'bg-blue-50/25' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {row.caseTitle}
                        </div>
                        {livePagesCount > 0 && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                            В текущем скане: {livePagesCount} стр.
                          </div>
                        )}
                        {onInspectUrl && (
                          <button
                            type="button"
                            onClick={() => onInspectUrl(row.targetUrl)}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                          >
                            Страница
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </td>

                      {/* Утверждение */}
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <textarea
                            rows={4}
                            value={factDraft.claim}
                            onChange={(e) =>
                              setFactDraft({ ...factDraft, claim: e.target.value })
                            }
                            aria-label={`Утверждение для ${row.caseTitle}`}
                            className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600 leading-relaxed"
                          />
                        ) : (
                          <div className="space-y-1">
                            <p className="text-slate-800 leading-relaxed">{row.claim}</p>
                            {row.discrepancyNote && (
                              <p className="text-[11px] text-amber-700 leading-snug">
                                Расхождение: {row.discrepancyNote}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Тип данных (измерено / оценка) */}
                      <td className="py-3 px-3">
                        <select
                          value={isEditing ? factDraft.dataType : row.dataType}
                          onChange={(e) =>
                            quickChangeFactType(row.id, e.target.value as FactDataType)
                          }
                          aria-label={`Тип данных для ${row.caseTitle}`}
                          className={`w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-200 hover:border-slate-300 rounded focus:outline-none focus:border-blue-600 cursor-pointer ${typeColorClass}`}
                        >
                          <option value="measured">Измерено</option>
                          <option value="mixed">Измерено + Оценка</option>
                          <option value="estimate">Оценка</option>
                          <option value="scenario">Расчётный сценарий</option>
                        </select>
                      </td>

                      {/* Источник */}
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <textarea
                            rows={3}
                            value={factDraft.source}
                            onChange={(e) =>
                              setFactDraft({ ...factDraft, source: e.target.value })
                            }
                            aria-label={`Источник для ${row.caseTitle}`}
                            className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600 leading-relaxed"
                          />
                        ) : (
                          <p className="text-slate-600 leading-relaxed">{row.source}</p>
                        )}
                      </td>

                      {/* Дата */}
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={factDraft.date}
                            onChange={(e) =>
                              setFactDraft({ ...factDraft, date: e.target.value })
                            }
                            aria-label={`Дата для ${row.caseTitle}`}
                            className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                          />
                        ) : (
                          <span className="font-mono tabular-nums text-slate-700">
                            {row.date}
                          </span>
                        )}
                      </td>

                      {/* Действия */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={saveEditFact}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Сохранить
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditFact}
                              aria-label="Отменить редактирование"
                              className="inline-flex items-center p-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditFact(row)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3 h-3" />
                            Изменить
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {error && (
        <div className="p-4 border border-red-200 bg-red-50 text-sm text-red-700 rounded-lg">
          {error}
        </div>
      )}

      {!siteAudit && !loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Готово к стратегическому AI-синтезу
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            {scanned.length === 0
              ? 'Запустите сканирование страниц в верхней панели, чтобы собрать реальные заголовки, объемы текстов, ссылки и технические ошибки со всего сайта pavelsamuta.com для генерации углублённого AI-отчёта.'
              : `Собраны данные по ${scanned.length} из ${pages.length} страниц. Нажмите «Сформировать AI-стратегию», чтобы дополнить 6-шаговый план автоматическим разбором каннибализации, мета-тегов и Schema.org по каждому разделу.`}
          </p>
        </div>
      )}

      {siteAudit && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                1. Итоговое резюме аудита
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed mt-2 whitespace-pre-line">
                {siteAudit.executiveSummary}
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                2. Позиционирование и коммерческая воронка
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed mt-2 whitespace-pre-line">
                {siteAudit.positioningAndFunnel}
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                3. Устранение каннибализации и структура разделов
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed mt-2 whitespace-pre-line">
                {siteAudit.cannibalizationStrategy}
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                4. Техническая дорожная карта и Schema.org
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed mt-2 whitespace-pre-line">
                {siteAudit.technicalAndSchemaRoadmap}
              </p>
            </div>
          </section>

          {/* Quick Wins Table */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Быстрые победы (Quick Wins)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-5">Направление</th>
                    <th className="py-3 px-4">Задача</th>
                    <th className="py-3 px-4">Охват</th>
                    <th className="py-3 px-5">Ожидаемый эффект</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {siteAudit.quickWins.map((qw, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">
                        {qw.area}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{qw.task}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {qw.affectedScope}
                      </td>
                      <td className="py-3 px-5 text-slate-700">{qw.impact}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Content Plan */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Рекомендации по контент-плану и доработке материалов
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {siteAudit.contentPlanRecommendations.map((rec, i) => (
                <div key={i} className="p-5 space-y-1">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-semibold text-slate-900">
                      {rec.topic}
                    </span>
                    <span className="text-xs font-medium text-slate-500 shrink-0">
                      {rec.targetSection}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {rec.rationale}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Nethouse CMS Action Mapping Reference */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Где вносить правки в панели конструктора Nethouse
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Сопоставление рекомендаций аудита со штатными разделами Nethouse CMS (без доработки серверного кода)
            </p>
          </div>
          <a
            href="https://nethouse.ru/about/instructions"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            Справка Nethouse
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="divide-y divide-slate-200 text-xs">
          {[
            {
              area: 'Title, Description, H1, индексация',
              path: 'Редактирование сайта / Настройка сайта → SEO-настройки',
              note: 'Задаются мета-теги, запрет/разрешение индексации (noindex), ЧПУ для статей и текстовых страниц.',
            },
            {
              area: 'Услуги, цены, кнопки заказа (/services)',
              path: 'Редактирование сайта → Каталог товаров и услуги',
              note: 'Размещение коммерческих карточек услуг, ориентиров стоимости, описаний по ЕСКД/CAD и CTA-кнопок.',
            },
            {
              area: 'Лид-формы и конверсионные врезки',
              path: 'Редактор 2.0 → Лид-форма и счетчик для акций',
              note: 'Встраивание форм сбора заявок и ТЗ в статьи и нижние блоки посадочных страниц услуг.',
            },
            {
              area: 'Фотоальбомы с числовыми ID (/photoalbums/ID)',
              path: 'Редактирование сайта → Фотогалерея',
              note: 'Числовой ID задается Nethouse автоматически; усиление SEO идет через Title/Description, подписи кейсов и ссылки из статей.',
            },
            {
              area: 'Микроразметка Schema.org и онлайн-чат',
              path: 'Настройка сайта → Виджеты и приложения',
              note: 'Подключение онлайн-консультанта, счетчиков аналитики и пользовательских HTML/JSON-LD блоков.',
            },
            {
              area: 'Домен, HTTPS, адаптивность и копирайт',
              path: 'Настройка сайта → Основные настройки / Домены / Дизайн сайта',
              note: 'Корректный перевод на HTTPS, склейка зеркал домена, выбор адаптивного шаблона и скрытие копирайта Nethouse.',
            },
          ].map((row) => (
            <div
              key={row.area}
              className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-baseline"
            >
              <div className="md:col-span-4 font-semibold text-slate-900">
                {row.area}
              </div>
              <div className="md:col-span-4 font-mono text-[11px] text-blue-700">
                {row.path}
              </div>
              <div className="md:col-span-4 text-slate-600">{row.note}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
