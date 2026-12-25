type SqlRunner = { query: (sql: string) => Promise<unknown> };

// Idempotent: the 2.51 instance command creates the table on instances that
// still run it, and the workspace command on instances whose cursor is already
// past the 2.51 instance block.
export const addViewContractSchema = async (
  runner: SqlRunner,
): Promise<void> => {
  await runner.query(
    `CREATE TABLE IF NOT EXISTS "core"."viewContract" (
      "workspaceId" uuid NOT NULL,
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
      "viewId" uuid NOT NULL,
      "purpose" text,
      "universe" jsonb,
      "fieldSources" jsonb NOT NULL DEFAULT '[]',
      "events" jsonb NOT NULL DEFAULT '[]',
      "responsible" jsonb,
      "ownerWorkspaceMemberId" uuid,
      "expectedFreshnessDays" integer NOT NULL DEFAULT '7',
      "expiresOn" date,
      "status" text NOT NULL,
      "lastDataChangeAt" TIMESTAMP WITH TIME ZONE,
      "lastReviewedAt" TIMESTAMP WITH TIME ZONE,
      "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "IDX_VIEW_CONTRACT_WORKSPACE_ID_VIEW_ID_UNIQUE" UNIQUE ("workspaceId", "viewId"),
      CONSTRAINT "PK_ffa07f11aaff56b5a265b266a59" PRIMARY KEY ("id"),
      CONSTRAINT "FK_b0faa6794a79eadb1179bb6e3b6" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_bcbbb84edf7c3c0b6a87ef01ea2" FOREIGN KEY ("viewId") REFERENCES "core"."view"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`,
  );
};
