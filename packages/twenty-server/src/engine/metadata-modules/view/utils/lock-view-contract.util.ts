import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

// The task columns are read with SQL because the entity hides them until the
// 2.51 instance command has run, which some instances never do.
export const lockViewContract = async (
  transactionScope: WorkspaceTransactionScope,
  viewId: string,
): Promise<ViewContractRow | undefined> => {
  const [contract] = await transactionScope.executeRawQuery(
    `SELECT "viewId", "purpose", "universe", "fieldSources", "events", "responsible",
       "ownerWorkspaceMemberId", "expectedFreshnessDays", "expiresOn"::text AS "expiresOn",
       "status", "statusChangedAt", "lastDataChangeAt", "taskId", "taskBody", "selectWarnings"
     FROM "core"."viewContract"
     WHERE "workspaceId" = $1 AND "viewId" = $2
     FOR UPDATE`,
    [transactionScope.workspaceId, viewId],
  );

  return contract as ViewContractRow | undefined;
};
