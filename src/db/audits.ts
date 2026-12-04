import { and, desc, eq, inArray } from 'drizzle-orm';
import type { AiSiteAudit, PageAuditResult } from '../types/audit.ts';
import { db } from './index.ts';
import { auditRuns, auditSnapshots } from './schema.ts';
import { getOrCreateUser } from './users.ts';

export interface SavedAuditState {
  pages: PageAuditResult[];
  siteAudit: AiSiteAudit | null;
  updatedAt: string;
}

export interface AuditRunSummary {
  id: number;
  domain: string;
  scannedCount: number;
  criticalCount: number;
  warningCount: number;
  avgReadability: string | null;
  createdAt: string;
}

export interface SavedSnapshotSummary {
  id: number;
  domain: string;
  scannedCount: number;
  pagesCount: number;
  hasSiteAudit: boolean;
  hasExtractedText: boolean;
  approxSizeKb: number;
  updatedAt: string;
}

export interface UserStorageInventory {
  snapshots: SavedSnapshotSummary[];
  runs: AuditRunSummary[];
}

export async function loadUserAuditState(
  uid: string,
  email: string,
  displayName: string | undefined,
  domain = 'pavelsamuta.com',
): Promise<{ snapshot: SavedAuditState | null; runs: AuditRunSummary[] }> {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);

    const [latestSnapshot] = await db
      .select()
      .from(auditSnapshots)
      .where(
        and(
          eq(auditSnapshots.userId, userRow.id),
          eq(auditSnapshots.domain, domain),
        ),
      )
      .orderBy(desc(auditSnapshots.updatedAt))
      .limit(1);

    const runRows = await db
      .select()
      .from(auditRuns)
      .where(
        and(eq(auditRuns.userId, userRow.id), eq(auditRuns.domain, domain)),
      )
      .orderBy(desc(auditRuns.createdAt))
      .limit(10);

    const snapshot: SavedAuditState | null = latestSnapshot
      ? {
          pages: Array.isArray(latestSnapshot.pagesJson)
            ? (latestSnapshot.pagesJson as PageAuditResult[])
            : [],
          siteAudit: (latestSnapshot.siteAuditJson as AiSiteAudit | null) ?? null,
          updatedAt: latestSnapshot.updatedAt.toISOString(),
        }
      : null;

    const runs: AuditRunSummary[] = runRows.map((r) => ({
      id: r.id,
      domain: r.domain,
      scannedCount: r.scannedCount,
      criticalCount: r.criticalCount,
      warningCount: r.warningCount,
      avgReadability: r.avgReadability,
      createdAt: r.createdAt.toISOString(),
    }));

    return { snapshot, runs };
  } catch (error) {
    console.error('Database query failed in loadUserAuditState:', error);
    throw new Error('Не удалось загрузить сохраненные данные аудита.', {
      cause: error,
    });
  }
}

export async function saveUserAuditState(
  uid: string,
  email: string,
  displayName: string | undefined,
  payload: {
    domain?: string;
    pages: PageAuditResult[];
    siteAudit: AiSiteAudit | null;
  },
): Promise<{ updatedAt: string }> {
  const domain = payload.domain ?? 'pavelsamuta.com';
  const compactPages = payload.pages.map((p) => ({
    ...p,
    extractedText: p.extractedText?.slice(0, 4500),
  }));
  const scannedCount = compactPages.filter(
    (p) => p.status === 'done' || p.status === 'error',
  ).length;

  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    const [existing] = await db
      .select({ id: auditSnapshots.id })
      .from(auditSnapshots)
      .where(
        and(
          eq(auditSnapshots.userId, userRow.id),
          eq(auditSnapshots.domain, domain),
        ),
      )
      .limit(1);

    const now = new Date();
    if (existing) {
      await db
        .update(auditSnapshots)
        .set({
          scannedCount,
          pagesJson: compactPages,
          siteAuditJson: payload.siteAudit,
          updatedAt: now,
        })
        .where(eq(auditSnapshots.id, existing.id));
    } else {
      await db.insert(auditSnapshots).values({
        userId: userRow.id,
        domain,
        scannedCount,
        pagesJson: compactPages,
        siteAuditJson: payload.siteAudit,
        updatedAt: now,
      });
    }

    return { updatedAt: now.toISOString() };
  } catch (error) {
    console.error('Database query failed in saveUserAuditState:', error);
    throw new Error('Не удалось сохранить состояние аудита.', {
      cause: error,
    });
  }
}

export async function recordUserAuditRun(
  uid: string,
  email: string,
  displayName: string | undefined,
  run: {
    domain?: string;
    scannedCount: number;
    criticalCount: number;
    warningCount: number;
    avgReadability?: string | null;
  },
): Promise<AuditRunSummary[]> {
  const domain = run.domain ?? 'pavelsamuta.com';
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    await db.insert(auditRuns).values({
      userId: userRow.id,
      domain,
      scannedCount: run.scannedCount,
      criticalCount: run.criticalCount,
      warningCount: run.warningCount,
      avgReadability: run.avgReadability ?? null,
    });

    const rows = await db
      .select()
      .from(auditRuns)
      .where(
        and(eq(auditRuns.userId, userRow.id), eq(auditRuns.domain, domain)),
      )
      .orderBy(desc(auditRuns.createdAt))
      .limit(10);

    return rows.map((r) => ({
      id: r.id,
      domain: r.domain,
      scannedCount: r.scannedCount,
      criticalCount: r.criticalCount,
      warningCount: r.warningCount,
      avgReadability: r.avgReadability,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed in recordUserAuditRun:', error);
    throw new Error('Не удалось сохранить запись о запуске сканирования.', {
      cause: error,
    });
  }
}

function summarizeSnapshotRow(row: {
  id: number;
  domain: string;
  scannedCount: number;
  pagesJson: unknown;
  siteAuditJson: unknown;
  updatedAt: Date;
}): SavedSnapshotSummary {
  const pages = Array.isArray(row.pagesJson)
    ? (row.pagesJson as PageAuditResult[])
    : [];
  const bytes =
    Buffer.byteLength(JSON.stringify(pages), 'utf8') +
    Buffer.byteLength(JSON.stringify(row.siteAuditJson ?? null), 'utf8');
  return {
    id: row.id,
    domain: row.domain,
    scannedCount: row.scannedCount,
    pagesCount: pages.length,
    hasSiteAudit: Boolean(row.siteAuditJson),
    hasExtractedText: pages.some((p) => Boolean(p.extractedText)),
    approxSizeKb: Math.round((bytes / 1024) * 10) / 10,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserStorageInventory(
  uid: string,
  email: string,
  displayName?: string,
): Promise<UserStorageInventory> {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);

    const [snapshotRows, runRows] = await Promise.all([
      db
        .select()
        .from(auditSnapshots)
        .where(eq(auditSnapshots.userId, userRow.id))
        .orderBy(desc(auditSnapshots.updatedAt)),
      db
        .select()
        .from(auditRuns)
        .where(eq(auditRuns.userId, userRow.id))
        .orderBy(desc(auditRuns.createdAt))
        .limit(100),
    ]);

    return {
      snapshots: snapshotRows.map(summarizeSnapshotRow),
      runs: runRows.map((r) => ({
        id: r.id,
        domain: r.domain,
        scannedCount: r.scannedCount,
        criticalCount: r.criticalCount,
        warningCount: r.warningCount,
        avgReadability: r.avgReadability,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error('Database query failed in getUserStorageInventory:', error);
    throw new Error('Не удалось загрузить список сохраненных данных.', {
      cause: error,
    });
  }
}

export async function deleteUserAuditRuns(
  uid: string,
  email: string,
  displayName: string | undefined,
  options: {
    runIds?: number[];
    keepLatest?: number;
    deleteAll?: boolean;
  },
): Promise<{ deletedCount: number; runs: AuditRunSummary[] }> {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    let deletedCount = 0;

    if (Array.isArray(options.runIds) && options.runIds.length > 0) {
      const validIds = options.runIds.filter(
        (id) => Number.isInteger(id) && id > 0,
      );
      if (validIds.length > 0) {
        const deleted = await db
          .delete(auditRuns)
          .where(
            and(
              eq(auditRuns.userId, userRow.id),
              inArray(auditRuns.id, validIds),
            ),
          )
          .returning({ id: auditRuns.id });
        deletedCount = deleted.length;
      }
    } else if (
      typeof options.keepLatest === 'number' &&
      Number.isInteger(options.keepLatest) &&
      options.keepLatest >= 0
    ) {
      const allRuns = await db
        .select({ id: auditRuns.id })
        .from(auditRuns)
        .where(eq(auditRuns.userId, userRow.id))
        .orderBy(desc(auditRuns.createdAt));

      const idsToDelete = allRuns
        .slice(options.keepLatest)
        .map((row) => row.id);
      if (idsToDelete.length > 0) {
        const deleted = await db
          .delete(auditRuns)
          .where(
            and(
              eq(auditRuns.userId, userRow.id),
              inArray(auditRuns.id, idsToDelete),
            ),
          )
          .returning({ id: auditRuns.id });
        deletedCount = deleted.length;
      }
    } else if (options.deleteAll) {
      const deleted = await db
        .delete(auditRuns)
        .where(eq(auditRuns.userId, userRow.id))
        .returning({ id: auditRuns.id });
      deletedCount = deleted.length;
    }

    const remainingRows = await db
      .select()
      .from(auditRuns)
      .where(eq(auditRuns.userId, userRow.id))
      .orderBy(desc(auditRuns.createdAt))
      .limit(100);

    return {
      deletedCount,
      runs: remainingRows.map((r) => ({
        id: r.id,
        domain: r.domain,
        scannedCount: r.scannedCount,
        criticalCount: r.criticalCount,
        warningCount: r.warningCount,
        avgReadability: r.avgReadability,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error('Database query failed in deleteUserAuditRuns:', error);
    throw new Error('Не удалось удалить записи истории запусков.', {
      cause: error,
    });
  }
}

export async function deleteUserPageSnapshots(
  uid: string,
  email: string,
  displayName: string | undefined,
  options: {
    snapshotIds?: number[];
    keepLatest?: number;
    deleteAll?: boolean;
  },
): Promise<{ deletedCount: number; snapshots: SavedSnapshotSummary[] }> {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    let deletedCount = 0;

    if (Array.isArray(options.snapshotIds) && options.snapshotIds.length > 0) {
      const validIds = options.snapshotIds.filter(
        (id) => Number.isInteger(id) && id > 0,
      );
      if (validIds.length > 0) {
        const deleted = await db
          .delete(auditSnapshots)
          .where(
            and(
              eq(auditSnapshots.userId, userRow.id),
              inArray(auditSnapshots.id, validIds),
            ),
          )
          .returning({ id: auditSnapshots.id });
        deletedCount = deleted.length;
      }
    } else if (
      typeof options.keepLatest === 'number' &&
      Number.isInteger(options.keepLatest) &&
      options.keepLatest >= 0
    ) {
      const allSnapshots = await db
        .select({ id: auditSnapshots.id })
        .from(auditSnapshots)
        .where(eq(auditSnapshots.userId, userRow.id))
        .orderBy(desc(auditSnapshots.updatedAt));

      const idsToDelete = allSnapshots
        .slice(options.keepLatest)
        .map((row) => row.id);
      if (idsToDelete.length > 0) {
        const deleted = await db
          .delete(auditSnapshots)
          .where(
            and(
              eq(auditSnapshots.userId, userRow.id),
              inArray(auditSnapshots.id, idsToDelete),
            ),
          )
          .returning({ id: auditSnapshots.id });
        deletedCount = deleted.length;
      }
    } else if (options.deleteAll) {
      const deleted = await db
        .delete(auditSnapshots)
        .where(eq(auditSnapshots.userId, userRow.id))
        .returning({ id: auditSnapshots.id });
      deletedCount = deleted.length;
    }

    const remainingRows = await db
      .select()
      .from(auditSnapshots)
      .where(eq(auditSnapshots.userId, userRow.id))
      .orderBy(desc(auditSnapshots.updatedAt));

    return {
      deletedCount,
      snapshots: remainingRows.map(summarizeSnapshotRow),
    };
  } catch (error) {
    console.error('Database query failed in deleteUserPageSnapshots:', error);
    throw new Error('Не удалось удалить снимки страниц.', {
      cause: error,
    });
  }
}

export async function pruneUserSnapshotPages(
  uid: string,
  email: string,
  displayName: string | undefined,
  options: {
    snapshotId: number;
    stripExtractedText?: boolean;
    removeErroredAndIdle?: boolean;
    olderThanDays?: number;
  },
): Promise<{
  snapshot: SavedSnapshotSummary | null;
  removedPagesCount: number;
  freedKb: number;
}> {
  try {
    const userRow = await getOrCreateUser(uid, email, displayName);
    const [target] = await db
      .select()
      .from(auditSnapshots)
      .where(
        and(
          eq(auditSnapshots.id, options.snapshotId),
          eq(auditSnapshots.userId, userRow.id),
        ),
      )
      .limit(1);

    if (!target) {
      return { snapshot: null, removedPagesCount: 0, freedKb: 0 };
    }

    const beforeBytes = Buffer.byteLength(
      JSON.stringify(target.pagesJson ?? []),
      'utf8',
    );
    const originalPages = Array.isArray(target.pagesJson)
      ? (target.pagesJson as PageAuditResult[])
      : [];

    const cutoffMs =
      typeof options.olderThanDays === 'number' && options.olderThanDays > 0
        ? Date.now() - options.olderThanDays * 24 * 60 * 60 * 1000
        : null;

    let nextPages = originalPages.filter((p) => {
      if (options.removeErroredAndIdle && p.status !== 'done') {
        return false;
      }
      if (cutoffMs !== null && p.scannedAt) {
        const scannedMs = Date.parse(p.scannedAt);
        if (!Number.isNaN(scannedMs) && scannedMs < cutoffMs) {
          return false;
        }
      }
      return true;
    });

    if (options.stripExtractedText) {
      nextPages = nextPages.map((p) => {
        const { extractedText: _removed, ...rest } = p;
        return rest;
      });
    }

    const removedPagesCount = originalPages.length - nextPages.length;
    const scannedCount = nextPages.filter(
      (p) => p.status === 'done' || p.status === 'error',
    ).length;

    const now = new Date();
    const [updated] = await db
      .update(auditSnapshots)
      .set({
        scannedCount,
        pagesJson: nextPages,
        updatedAt: now,
      })
      .where(
        and(
          eq(auditSnapshots.id, target.id),
          eq(auditSnapshots.userId, userRow.id),
        ),
      )
      .returning();

    const afterBytes = Buffer.byteLength(JSON.stringify(nextPages), 'utf8');
    const freedKb = Math.max(
      0,
      Math.round(((beforeBytes - afterBytes) / 1024) * 10) / 10,
    );

    return {
      snapshot: updated ? summarizeSnapshotRow(updated) : null,
      removedPagesCount,
      freedKb,
    };
  } catch (error) {
    console.error('Database query failed in pruneUserSnapshotPages:', error);
    throw new Error('Не удалось оптимизировать снимок страниц.', {
      cause: error,
    });
  }
}

