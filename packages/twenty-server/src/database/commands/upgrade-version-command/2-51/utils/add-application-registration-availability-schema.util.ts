type SqlRunner = { query: (sql: string) => Promise<unknown> };

// Two new tables and no column on an existing one, so every applicationRegistration
// SELECT stays identical before and after this step. Every statement is
// idempotent: the 2.51 instance command creates them on instances that still
// run it, and the once-only workspace command on instances whose cursor is
// already past the 2.51 instance block.
export const addApplicationRegistrationAvailabilitySchema = async (
  runner: SqlRunner,
): Promise<void> => {
  await runner.query(
    `CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationAccess" (
      "applicationRegistrationId" uuid NOT NULL,
      "availability" text NOT NULL,
      "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updatedByUserId" uuid,
      CONSTRAINT "PK_7edee51b11d770bc2486d07c9ee" PRIMARY KEY ("applicationRegistrationId"),
      CONSTRAINT "FK_7edee51b11d770bc2486d07c9ee" FOREIGN KEY ("applicationRegistrationId") REFERENCES "core"."applicationRegistration"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_0cc9266384059a19f475c6d7c46" FOREIGN KEY ("updatedByUserId") REFERENCES "core"."user"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    )`,
  );
  await runner.query(
    `CREATE TABLE IF NOT EXISTS "core"."applicationRegistrationGrant" (
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
      "applicationRegistrationId" uuid NOT NULL,
      "workspaceId" uuid NOT NULL,
      "grantedByUserId" uuid,
      "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "IDX_APP_REGISTRATION_GRANT_REGISTRATION_ID_WORKSPACE_ID_UNIQUE" UNIQUE ("applicationRegistrationId", "workspaceId"),
      CONSTRAINT "PK_a3d98b9f5a9ce11ce9d4a47de46" PRIMARY KEY ("id"),
      CONSTRAINT "FK_d484345b78e93110eaeb9480d0f" FOREIGN KEY ("applicationRegistrationId") REFERENCES "core"."applicationRegistration"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_39361c1eb81e4edc6a4c56223d8" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_96d6b7470f0acaadc18fb57724a" FOREIGN KEY ("grantedByUserId") REFERENCES "core"."user"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    )`,
  );
  await runner.query(
    `CREATE INDEX IF NOT EXISTS "IDX_APP_REGISTRATION_GRANT_WORKSPACE_ID" ON "core"."applicationRegistrationGrant" ("workspaceId")`,
  );
};
