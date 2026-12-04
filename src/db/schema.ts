import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditSnapshots = pgTable('audit_snapshots', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  domain: text('domain').notNull().default('pavelsamuta.com'),
  scannedCount: integer('scanned_count').notNull().default(0),
  pagesJson: jsonb('pages_json').notNull(),
  siteAuditJson: jsonb('site_audit_json'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditRuns = pgTable('audit_runs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  domain: text('domain').notNull().default('pavelsamuta.com'),
  scannedCount: integer('scanned_count').notNull().default(0),
  criticalCount: integer('critical_count').notNull().default(0),
  warningCount: integer('warning_count').notNull().default(0),
  avgReadability: text('avg_readability'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  snapshots: many(auditSnapshots),
  runs: many(auditRuns),
}));

export const auditSnapshotsRelations = relations(auditSnapshots, ({ one }) => ({
  owner: one(users, {
    fields: [auditSnapshots.userId],
    references: [users.id],
  }),
}));

export const auditRunsRelations = relations(auditRuns, ({ one }) => ({
  owner: one(users, {
    fields: [auditRuns.userId],
    references: [users.id],
  }),
}));
