/**
 * One row per UTC day holding ONLY the day's Blockchair request-unit total and
 * which alert thresholds have already been emailed. No visitor, address or
 * account data is stored here.
 */
import { date, integer, numeric, timestamp } from "drizzle-orm/pg-core";
import { skunkscanPgSchema } from "../candidates/schema";

export const blockchairUsage = skunkscanPgSchema.table("blockchair_usage", {
  // UTC calendar day, "YYYY-MM-DD".
  day: date("day", { mode: "string" }).primaryKey(),
  // Blockchair's request_cost is fractional (e.g. 1.9 per dashboard call), so
  // this is NOT an integer column.
  units: numeric("units", { precision: 12, scale: 3 }).notNull().default("0"),
  // Alert thresholds (percent of the daily budget) already emailed that day.
  alertedPercents: integer("alerted_percents").array().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const abuseSchema = { blockchairUsage } as const;
