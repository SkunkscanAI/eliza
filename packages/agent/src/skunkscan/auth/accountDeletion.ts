/**
 * Self-service account deletion: removes a user and everything stored against
 * them - login sessions, pending verification/reset tokens, saved searches -
 * in ONE SQL statement, so it either all happens or none of it does.
 *
 * The foreign keys on sessions, verification_tokens and investigations are
 * ON DELETE CASCADE, so deleting the user row alone would already remove them;
 * the explicit deletes are belt and braces so this stays correct even if a
 * future table reference loses its cascade. Wallet addresses recorded in
 * scam_pattern_candidates are not tied to any account and are not touched.
 */
import { executeRawSql, sqlText, type RuntimeDb } from "../candidates/sql";

const USERS_TABLE = "skunkscan.users";
const SESSIONS_TABLE = "skunkscan.sessions";
const VERIFICATION_TOKENS_TABLE = "skunkscan.verification_tokens";
const INVESTIGATIONS_TABLE = "skunkscan.investigations";

// Returns true if a user row was deleted, false if there was no such user.
export async function deleteAccount(db: RuntimeDb, userId: string): Promise<boolean> {
  const id = sqlText(userId);

  const rows = await executeRawSql(
    db,
    `WITH deleted_sessions AS (
       DELETE FROM ${SESSIONS_TABLE} WHERE user_id = ${id} RETURNING 1
     ),
     deleted_tokens AS (
       DELETE FROM ${VERIFICATION_TOKENS_TABLE} WHERE user_id = ${id} RETURNING 1
     ),
     deleted_searches AS (
       DELETE FROM ${INVESTIGATIONS_TABLE} WHERE owner_id = ${id} RETURNING 1
     )
     DELETE FROM ${USERS_TABLE} WHERE id = ${id} RETURNING id`,
  );

  return rows.length > 0;
}
