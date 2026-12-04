import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Loader2,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatModelId,
  ChatRole,
  PageAuditResult,
} from '../types/audit.ts';
import {
  analyzeContentGaps,
  computeLinkEquityDistribution,
  findCannibalizationPairs,
} from '../utils/auditAnalytics.ts';

interface AuditChatbotProps {
  pages: PageAuditResult[];
  inboundMap: Map<string, string[]>;
}

const ROLE_OPTIONS: Array<{ id: ChatRole; label: string }> = [
  { id: 'seo', label: 'SEO-архитектор' },
  { id: 'eeat', label: 'Редактор E-E-A-T' },
  { id: 'conversion', label: 'B2B-конверсия' },
];

const MODEL_OPTIONS: Array<{ id: ChatModelId; label: string }> = [
  { id: 'gemini-4-hydrogen', label: 'Hydrogen (базовая + поиск)' },
  { id: 'gemini-4-carbon', label: 'Carbon (глубокий анализ)' },
  { id: 'gemini-3.1-flash-lite', label: 'Flash Lite (быстрая)' },
];

const QUICK_PROMPTS = [
  'Какие страницы-сироты нужно срочно перелинковать с разделом «Услуги»?',
  'Какие темы для инженерных услуг сейчас востребованы в поиске по ЕСКД и 3D?',
  'Как усилить коммерческую конверсию статей про реверс-инжиниринг?',
];

export function AuditChatbot({ pages, inboundMap }: AuditChatbotProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [role, setRole] = useState<ChatRole>('seo');
  const [model, setModel] = useState<ChatModelId>('gemini-4-hydrogen');
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isLoading]);

  const siteContext = useMemo(() => {
    const scanned = pages.filter((p) => p.status === 'done');
    const equity = computeLinkEquityDistribution(pages);
    const gaps = analyzeContentGaps(pages);
    const cannibalization = findCannibalizationPairs(pages);

    const orphanPaths = equity.nodes
      .filter((n) => n.tier === 'orphan')
      .slice(0, 12)
      .map((n) => n.path);

    const weakPaths = equity.nodes
      .filter((n) => n.tier === 'weak')
      .slice(0, 12)
      .map((n) => n.path);

    const topAuthority = equity.nodes.slice(0, 8).map((n) => ({
      path: n.path,
      pageRank: n.equityScore,
      inbound: n.inboundCount,
      outbound: n.outboundCount,
    }));

    return {
      domain: 'pavelsamuta.com',
      totalUrls: pages.length,
      scannedUrls: scanned.length,
      totalInternalLinks: equity.totalInternalLinks,
      orphanCount: equity.orphanCount,
      weakCount: equity.weakCount,
      orphanPaths,
      weakPaths,
      topAuthority,
      topCannibalization: cannibalization.slice(0, 5).map((c) => ({
        a: c.urlA,
        b: c.urlB,
        score: c.similarityScore,
      })),
      missingTopics: gaps
        .filter((g) => g.status === 'gap')
        .slice(0, 8)
        .map((g) => g.topic.topic),
      servicesZeroInbound: pages
        .filter(
          (p) =>
            p.section === 'services' &&
            (inboundMap.get(p.url)?.length ?? 0) === 0,
        )
        .map((p) => p.path),
    };
  }, [pages, inboundMap]);

  const handleToggleSearch = (enabled: boolean) => {
    setUseSearchGrounding(enabled);
    if (enabled && model !== 'gemini-4-hydrogen') {
      setModel('gemini-4-hydrogen');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isLoading) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    if (!textOverride) setInput('');
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/audit/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          role,
          model: useSearchGrounding ? 'gemini-4-hydrogen' : model,
          useSearchGrounding,
          siteContext,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось получить ответ ассистента');
      }

      const replyMessage: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: data.reply || 'Пустой ответ от модели.',
        modelUsed: data.modelUsed,
        sources: Array.isArray(data.sources) ? data.sources : [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, replyMessage]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Сбой при обращении к AI-ассистенту',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-md shadow-lg transition-colors cursor-pointer"
      >
        <MessageSquare className="w-4 h-4 text-blue-400" />
        Ассистент аудита
      </button>
    );
  }

  return (
    <aside
      aria-label="Ассистент по аудиту и SEO"
      className="fixed bottom-4 right-4 z-50 w-[430px] max-w-[calc(100vw-2rem)] h-[610px] max-h-[calc(100vh-5rem)] bg-white border border-slate-200 rounded-lg shadow-xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">
            Ассистент аудита pavelsamuta.com
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            Многошаговый диалог по SEO, перелинковке и рынку
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setErrorMsg(null);
              }}
              title="Очистить историю диалога"
              className="p-1.5 text-slate-400 hover:text-white rounded-sm cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Свернуть ассистента"
            className="p-1.5 text-slate-400 hover:text-white rounded-sm cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Controls: Role, Model, Google Search toggle */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as ChatRole)}
            aria-label="Роль эксперта"
            className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={useSearchGrounding ? 'gemini-4-hydrogen' : model}
            onChange={(e) => setModel(e.target.value as ChatModelId)}
            disabled={useSearchGrounding}
            aria-label="Модель"
            className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Globe
              className={`w-3.5 h-3.5 ${
                useSearchGrounding ? 'text-blue-600' : 'text-slate-400'
              }`}
            />
            Подтверждать фактами из Google Поиска
          </span>
          <input
            type="checkbox"
            checked={useSearchGrounding}
            onChange={(e) => handleToggleSearch(e.target.checked)}
            className="h-3.5 w-3.5 accent-blue-600 cursor-pointer"
          />
        </label>
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-white">
        {messages.length === 0 ? (
          <div className="space-y-3 pt-2">
            <p className="text-xs text-slate-600 leading-relaxed">
              Задайте вопрос по результатам сканирования ({siteContext.scannedUrls} из{' '}
              {siteContext.totalUrls} стр.): перелинковке, PageRank, мета-тегам или проверьте актуальный спрос через Google Поиск.
            </p>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">
                Быстрые запросы:
              </div>
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] rounded-md px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {msg.text}
              </div>

              {msg.role === 'model' && msg.sources && msg.sources.length > 0 && (
                <div className="mt-1.5 max-w-[90%] space-y-1">
                  <div className="text-[11px] font-medium text-slate-500">
                    Источники Google Поиска:
                  </div>
                  <div className="flex flex-col gap-1">
                    {msg.sources.slice(0, 5).map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] text-blue-600 hover:text-blue-700 hover:underline truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 px-1 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            Формирую ответ...
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Input Area */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="p-3 border-t border-slate-200 bg-slate-50/70 flex items-end gap-2 shrink-0"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder="Спросите про перелинковку, PageRank, заголовки..."
          className="flex-1 resize-none text-xs bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={!input.trim() || isLoading}
          aria-label="Отправить сообщение"
          className="px-3 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white rounded-md transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
