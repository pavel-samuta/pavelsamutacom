import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiStrategyView } from './components/AiStrategyView.tsx';
import { AuditChatbot } from './components/AuditChatbot.tsx';
import { ExportReportModal } from './components/ExportReportModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { RegistryView } from './components/RegistryView.tsx';
import { SemanticsView } from './components/SemanticsView.tsx';
import { Sidebar, type IssueFilter } from './components/Sidebar.tsx';
import { SiteTopology3D } from './components/SiteTopology3D.tsx';
import { TopBar } from './components/TopBar.tsx';
import { useAuth } from './contexts/AuthContext.tsx';
import { classifyUrl, INITIAL_TARGET_URLS } from './data/targetUrls.ts';
import type {
  ActiveTab,
  AiPageAudit,
  AiSiteAudit,
  PageAuditResult,
  PageSection,
  SpecificSeoIssueFilter,
} from './types/audit.ts';
import {
  computeFleschKincaidReadability,
  computeInboundLinksMap,
  matchesSpecificSeoIssue,
} from './utils/auditAnalytics.ts';
import { exportAuditCsv, exportAuditMarkdown } from './utils/exporters.ts';

const STORAGE_KEY = 'pavelsamuta_audit_v1';
const BATCH_SIZE = 6;

function createInitialPages(): PageAuditResult[] {
  return INITIAL_TARGET_URLS.map((entry) => ({
    url: entry.url,
    path: entry.path,
    section: entry.section,
    status: 'idle',
  }));
}

function loadSavedState(): {
  pages: PageAuditResult[];
  siteAudit: AiSiteAudit | null;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { pages: createInitialPages(), siteAudit: null };
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      const resetScanning = parsed.pages.map((p: PageAuditResult) =>
        p.status === 'scanning' ? { ...p, status: 'idle' as const } : p,
      );
      return {
        pages: resetScanning,
        siteAudit: parsed.siteAudit ?? null,
      };
    }
  } catch {
    // Fallback to initial pages
  }
  return { pages: createInitialPages(), siteAudit: null };
}

export default function App() {
  const { user, authError, clearAuthError, getAccessToken } = useAuth();
  const initial = useMemo(() => loadSavedState(), []);
  const [pages, setPages] = useState<PageAuditResult[]>(initial.pages);
  const [siteAudit, setSiteAudit] = useState<AiSiteAudit | null>(initial.siteAudit);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedSection, setSelectedSection] = useState<PageSection | 'all'>('all');
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [specificIssueFilter, setSpecificIssueFilter] =
    useState<SpecificSeoIssueFilter | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [storageRefreshSignal, setStorageRefreshSignal] = useState(0);
  const stopRequestedRef = useRef(false);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const siteAuditRef = useRef(siteAudit);
  siteAuditRef.current = siteAudit;
  const hydratedUidRef = useRef<string | null>(null);
  const skipNextRemoteSaveRef = useRef(false);

  // Persist to localStorage (excluding large raw extractedText if huge, keep up to 4.5KB)
  useEffect(() => {
    try {
      const compactPages = pages.map((p) => ({
        ...p,
        extractedText: p.extractedText?.slice(0, 4500),
      }));
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ pages: compactPages, siteAudit }),
      );
    } catch {
      // Ignore quota exceeded
    }
  }, [pages, siteAudit]);

  // Hydrate saved user snapshot on sign-in
  useEffect(() => {
    if (!user) {
      hydratedUidRef.current = null;
      return;
    }
    if (hydratedUidRef.current === user.uid) return;

    let cancelled = false;
    const uid = user.uid;

    const hydrate = async () => {
      try {
        const token = await getAccessToken();
        if (!token || cancelled) return;

        const response = await fetch('/api/user/audit-state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok || cancelled) return;

        const data = (await response.json()) as {
          snapshot?: {
            pages?: PageAuditResult[];
            siteAudit?: AiSiteAudit | null;
          } | null;
        };
        if (cancelled) return;

        const remotePages = data.snapshot?.pages;
        if (Array.isArray(remotePages) && remotePages.length > 0) {
          const sanitizedPages = remotePages.map((p) =>
            p.status === 'scanning' ? { ...p, status: 'idle' as const } : p,
          );
          skipNextRemoteSaveRef.current = true;
          setPages(sanitizedPages);
          if (data.snapshot?.siteAudit !== undefined) {
            setSiteAudit(data.snapshot.siteAudit ?? null);
          }
        } else if (pagesRef.current.some((p) => p.status === 'done')) {
          await fetch('/api/user/audit-state', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              domain: 'pavelsamuta.com',
              pages: pagesRef.current.map((p) => ({
                ...p,
                extractedText: p.extractedText?.slice(0, 4500),
              })),
              siteAudit: siteAuditRef.current,
            }),
          });
        }

        hydratedUidRef.current = uid;
      } catch {
        hydratedUidRef.current = uid;
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [user, getAccessToken]);

  // Debounced persistence of snapshot changes when signed in
  useEffect(() => {
    if (!user || isScanning || hydratedUidRef.current !== user.uid) return;
    if (skipNextRemoteSaveRef.current) {
      skipNextRemoteSaveRef.current = false;
      return;
    }

    const timer = setTimeout(() => {
      const syncState = async () => {
        try {
          const token = await getAccessToken();
          if (!token) return;
          const compactPages = pages.map((p) => ({
            ...p,
            extractedText: p.extractedText?.slice(0, 4500),
          }));
          const putRes = await fetch('/api/user/audit-state', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              domain: 'pavelsamuta.com',
              pages: compactPages,
              siteAudit,
            }),
          });
          if (putRes.ok) {
            setStorageRefreshSignal((n) => n + 1);
          }
        } catch {
          // Non-blocking background sync
        }
      };
      void syncState();
    }, 1500);

    return () => clearTimeout(timer);
  }, [user, pages, siteAudit, isScanning, getAccessToken]);

  const inboundMap = useMemo(() => computeInboundLinksMap(pages), [pages]);

  const hasActiveFilter =
    selectedSection !== 'all' ||
    issueFilter !== 'all' ||
    specificIssueFilter !== null;
  const filteredPagesForExport = useMemo(() => {
    return pages.filter((p) => {
      if (selectedSection !== 'all' && p.section !== selectedSection) return false;
      const crit = (p.issues ?? []).filter((i) => i.severity === 'critical').length;
      const warn = (p.issues ?? []).filter((i) => i.severity === 'warning').length;
      if (issueFilter === 'critical' && crit === 0) return false;
      if (issueFilter === 'warning' && (crit > 0 || warn === 0)) return false;
      if (issueFilter === 'clean' && (p.status !== 'done' || crit > 0 || warn > 0)) {
        return false;
      }
      if (issueFilter === 'pending' && p.status !== 'idle' && p.status !== 'scanning') {
        return false;
      }
      if (specificIssueFilter && !matchesSpecificSeoIssue(p, specificIssueFilter)) {
        return false;
      }
      return true;
    });
  }, [pages, selectedSection, issueFilter, specificIssueFilter]);

  const scannedCount = useMemo(
    () => pages.filter((p) => p.status === 'done' || p.status === 'error').length,
    [pages],
  );

  const runBatchCrawl = useCallback(async (targetUrls: string[]) => {
    if (targetUrls.length === 0) return;
    stopRequestedRef.current = false;
    setIsScanning(true);
    setScanError(null);

    try {
      for (let i = 0; i < targetUrls.length; i += BATCH_SIZE) {
        if (stopRequestedRef.current) break;

        const batch = targetUrls.slice(i, i + BATCH_SIZE);
        const batchSet = new Set(batch);

        setPages((prev) =>
          prev.map((p) =>
            batchSet.has(p.url) ? { ...p, status: 'scanning' } : p,
          ),
        );

        const response = await fetch('/api/audit/scan-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: batch }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Ошибка сканирования пакета URL');
        }

        const resultMap = new Map<string, PageAuditResult>();
        for (const r of (data.results ?? []) as PageAuditResult[]) {
          resultMap.set(r.url, r);
        }

        setPages((prev) => {
          const next = prev.map((p) => {
            const updated = resultMap.get(p.url);
            if (!updated) return p;
            return {
              ...updated,
              aiAudit: p.aiAudit,
            };
          });
          pagesRef.current = next;
          return next;
        });
      }

      if (user && targetUrls.length > 1 && !stopRequestedRef.current) {
        try {
          const token = await getAccessToken();
          if (token) {
            const latestPages = pagesRef.current;
            const donePages = latestPages.filter((p) => p.status === 'done');
            const criticalCount = latestPages.filter((p) =>
              (p.issues ?? []).some((iss) => iss.severity === 'critical'),
            ).length;
            const warningCount = latestPages.filter(
              (p) =>
                !(p.issues ?? []).some((iss) => iss.severity === 'critical') &&
                (p.issues ?? []).some((iss) => iss.severity === 'warning'),
            ).length;
            const scores = donePages
              .map((p) => computeFleschKincaidReadability(p).score)
              .filter((s): s is number => s !== null);
            const avgReadability =
              scores.length > 0
                ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
                : null;

            const runRes = await fetch('/api/user/audit-runs', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                domain: 'pavelsamuta.com',
                scannedCount: donePages.length,
                criticalCount,
                warningCount,
                avgReadability,
              }),
            });
            if (runRes.ok) {
              setStorageRefreshSignal((n) => n + 1);
            }
          }
        } catch {
          // Non-blocking background run history record
        }
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Сбой соединения при сканировании',
      );
      setPages((prev) =>
        prev.map((p) =>
          p.status === 'scanning' ? { ...p, status: 'idle' } : p,
        ),
      );
    } finally {
      setIsScanning(false);
    }
  }, [user, getAccessToken]);

  // Auto-start scan on first load if nothing scanned yet
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    const hasDone = pagesRef.current.some((p) => p.status === 'done');
    if (!hasDone) {
      const pendingUrls = pagesRef.current.map((p) => p.url);
      void runBatchCrawl(pendingUrls);
    }
  }, [runBatchCrawl]);

  const handleStartScan = () => {
    const pending = pages
      .filter((p) => p.status === 'idle' || p.status === 'error')
      .map((p) => p.url);
    const targets = pending.length > 0 ? pending : pages.map((p) => p.url);
    void runBatchCrawl(targets);
  };

  const handleStopScan = () => {
    stopRequestedRef.current = true;
  };

  const handleRescanAll = () => {
    const allUrls = pages.map((p) => p.url);
    setPages((prev) =>
      prev.map((p) => ({
        url: p.url,
        path: p.path,
        section: p.section,
        status: 'idle',
        aiAudit: p.aiAudit,
      })),
    );
    void runBatchCrawl(allUrls);
  };

  const handleRescanPage = (url: string) => {
    void runBatchCrawl([url]);
  };

  const handleSaveAiAudit = (url: string, audit: AiPageAudit) => {
    setPages((prev) =>
      prev.map((p) => (p.url === url ? { ...p, aiAudit: audit } : p)),
    );
  };

  const handleAddUrls = (rawUrls: string[]) => {
    const existing = new Set(pages.map((p) => p.url));
    const additions: PageAuditResult[] = [];
    for (const raw of rawUrls) {
      const entry = classifyUrl(raw);
      if (!existing.has(entry.url)) {
        existing.add(entry.url);
        additions.push({
          url: entry.url,
          path: entry.path,
          section: entry.section,
          status: 'idle',
        });
      }
    }
    if (additions.length > 0) {
      setPages((prev) => [...prev, ...additions]);
      void runBatchCrawl(additions.map((a) => a.url));
    }
  };

  const handleNavigateRegistry = (
    section: PageSection | 'all',
    filter: IssueFilter,
    specificIssue?: SpecificSeoIssueFilter,
  ) => {
    setSelectedSection(section);
    setIssueFilter(filter);
    setSpecificIssueFilter(specificIssue ?? null);
    setActiveTab('registry');
  };

  const handleInspectUrl = (url: string) => {
    setSelectedSection('all');
    setIssueFilter('all');
    setSpecificIssueFilter(null);
    setSelectedUrl(url);
    setActiveTab('registry');
  };

  const handleClearLocalCache = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setPages(createInitialPages());
    setSiteAudit(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isScanning={isScanning}
        onStartScan={handleStartScan}
        onStopScan={handleStopScan}
        onToggleMobileSidebar={() => setMobileSidebarOpen(true)}
      />

      <div className="flex flex-1 min-h-0">
        <Sidebar
          pages={pages}
          selectedSection={selectedSection}
          onSelectSection={(section) => {
            setSelectedSection(section);
            setSpecificIssueFilter(null);
          }}
          issueFilter={issueFilter}
          onSelectIssueFilter={(filter) => {
            setIssueFilter(filter);
            setSpecificIssueFilter(null);
          }}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isScanning={isScanning}
          scannedCount={scannedCount}
          totalCount={pages.length}
          onExportCsv={() => exportAuditCsv(pages)}
          onExportMarkdown={() =>
            exportAuditMarkdown(pages, inboundMap, siteAudit)
          }
          onOpenExportModal={() => setExportModalOpen(true)}
          onAddUrls={handleAddUrls}
          onRescanAll={handleRescanAll}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {authError && (
            <div className="mb-4 p-3 border border-amber-200 bg-amber-50 text-xs text-amber-800 rounded-md flex items-center justify-between gap-4">
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Скрыть
              </button>
            </div>
          )}

          {scanError && (
            <div className="mb-6 p-3 border border-red-200 bg-red-50 text-xs text-red-700 rounded-md flex items-center justify-between gap-4">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => setScanError(null)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Скрыть
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              pages={pages}
              inboundMap={inboundMap}
              isScanning={isScanning}
              onStartScan={handleStartScan}
              onNavigateRegistry={handleNavigateRegistry}
              onNavigateTab={setActiveTab}
              onOpenExportModal={() => setExportModalOpen(true)}
              onInspectUrl={handleInspectUrl}
              storageRefreshSignal={storageRefreshSignal}
              onLocalCacheCleared={handleClearLocalCache}
            />
          )}

          {activeTab === 'registry' && (
            <RegistryView
              pages={pages}
              inboundMap={inboundMap}
              selectedSection={selectedSection}
              issueFilter={issueFilter}
              specificIssueFilter={specificIssueFilter}
              onClearSpecificIssue={() => setSpecificIssueFilter(null)}
              selectedUrl={selectedUrl}
              onSelectUrl={setSelectedUrl}
              onRescanPage={handleRescanPage}
              onSaveAiAudit={handleSaveAiAudit}
            />
          )}

          {activeTab === 'semantics' && (
            <SemanticsView
              pages={pages}
              inboundMap={inboundMap}
              onInspectUrl={handleInspectUrl}
            />
          )}

          {activeTab === 'topology3d' && (
            <SiteTopology3D
              pages={pages}
              onInspectUrl={handleInspectUrl}
            />
          )}

          {activeTab === 'strategy' && (
            <AiStrategyView
              pages={pages}
              inboundMap={inboundMap}
              siteAudit={siteAudit}
              onSaveSiteAudit={setSiteAudit}
              onInspectUrl={handleInspectUrl}
            />
          )}
        </main>
      </div>

      <ExportReportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        allPages={pages}
        filteredPages={filteredPagesForExport}
        hasActiveFilter={hasActiveFilter}
        inboundMap={inboundMap}
        siteAudit={siteAudit}
      />

      <AuditChatbot pages={pages} inboundMap={inboundMap} />
    </div>
  );
}
