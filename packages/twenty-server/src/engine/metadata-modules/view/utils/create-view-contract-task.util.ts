import { FieldActorSource } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { v4 } from 'uuid';

import { transformRichTextValue } from 'src/engine/core-modules/record-transformer/utils/transform-rich-text.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

export const createViewContractTask = async ({
  transactionScope,
  title,
  body,
  ownerWorkspaceMemberId,
  shouldSkipEventEmission = false,
}: {
  transactionScope: WorkspaceTransactionScope;
  title: string;
  body?: string;
  ownerWorkspaceMemberId: string | null;
  shouldSkipEventEmission?: boolean;
}): Promise<string> => {
  const id = v4();
  const actor = {
    source: FieldActorSource.SYSTEM,
    name: 'System',
    workspaceMemberId: null,
    context: {},
  };

  await transactionScope
    .getRepository(
      'task',
      { shouldBypassPermissionChecks: true },
      { shouldSkipEventEmission },
    )
    .insert({
      id,
      title,
      ...(isDefined(body) && {
        bodyV2: transformRichTextValue({ markdown: body }),
      }),
      status: 'TODO',
      assigneeId: ownerWorkspaceMemberId,
      createdBy: actor,
      updatedBy: actor,
    });

  return id;
};
