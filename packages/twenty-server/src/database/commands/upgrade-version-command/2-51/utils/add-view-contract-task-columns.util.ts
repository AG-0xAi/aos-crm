type SqlRunner = { query: (sql: string) => Promise<unknown> };

// Idempotent: run by the instance command on instances that still run the 2.51
// instance block, and by the workspace command on the ones already past it.
export const addViewContractTaskColumns = async (
  runner: SqlRunner,
): Promise<void> => {
  await runner.query(
    `ALTER TABLE "core"."viewContract"
       ADD COLUMN IF NOT EXISTS "statusChangedAt" TIMESTAMP WITH TIME ZONE,
       ADD COLUMN IF NOT EXISTS "taskId" uuid,
       ADD COLUMN IF NOT EXISTS "taskBody" text,
       ADD COLUMN IF NOT EXISTS "selectWarnings" jsonb NOT NULL DEFAULT '[]'`,
  );
};
