import { isNonEmptyString } from '@sniptt/guards';
import { type RichTextMetadata } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { transformRichTextValue } from 'src/engine/core-modules/record-transformer/utils/transform-rich-text.util';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { createViewContractTask } from 'src/engine/metadata-modules/view/utils/create-view-contract-task.util';
import { isViewContractTaskOpen } from 'src/engine/metadata-modules/view/utils/is-view-contract-task-open.util';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

const appendLine = (
  body: RichTextMetadata | null,
  line: string,
): RichTextMetadata => {
  const { tiptap } = transformRichTextValue(body ?? {});

  if (!isNonEmptyString(tiptap)) {
    return transformRichTextValue({ markdown: line });
  }

  const document = JSON.parse(tiptap);

  return transformRichTextValue({
    tiptap: JSON.stringify({
      ...document,
      content: [
        ...(document.content ?? []),
        { type: 'paragraph', content: [{ type: 'text', text: line }] },
      ],
    }),
  });
};

// Keeps the one task of a contract in step with it. The contract row must be
// locked, so two writers cannot both miss the open task.
export const syncViewContractTask = async ({
  transactionScope,
  contract,
  assigneeId,
  finalTaskStatuses,
  isTransition,
  hasOwnerChanged = false,
  shouldDropSelectWarnings = false,
  newSelectWarning,
  closingReason,
  buildContent,
}: {
  transactionScope: WorkspaceTransactionScope;
  contract: Pick<
    ViewContractRow,
    'viewId' | 'status' | 'taskId' | 'taskBody' | 'selectWarnings'
  >;
  assigneeId: string | null;
  finalTaskStatuses: string[];
  isTransition: boolean;
  hasOwnerChanged?: boolean;
  shouldDropSelectWarnings?: boolean;
  newSelectWarning?: string;
  closingReason: string;
  buildContent: (selectWarnings: string[]) => { title: string; body: string };
}): Promise<void> => {
  const taskRepository = transactionScope.getRepository('task', {
    shouldBypassPermissionChecks: true,
  });
  const linkedTask = isDefined(contract.taskId)
    ? await taskRepository.findOneBy({ id: contract.taskId })
    : null;
  const openTask =
    isDefined(linkedTask) &&
    isViewContractTaskOpen(linkedTask, finalTaskStatuses)
      ? linkedTask
      : null;
  // A finished task takes its warnings with it
  const selectWarnings = [
    ...new Set([
      ...(isDefined(openTask) && !shouldDropSelectWarnings
        ? contract.selectWarnings
        : []),
      ...(isDefined(newSelectWarning) ? [newSelectWarning] : []),
    ]),
  ];

  const save = async (
    taskId: string | null,
    taskBody: string | null,
  ): Promise<void> => {
    if (
      taskId === contract.taskId &&
      taskBody === contract.taskBody &&
      JSON.stringify(selectWarnings) === JSON.stringify(contract.selectWarnings)
    ) {
      return;
    }

    await transactionScope.executeRawQuery(
      `UPDATE "core"."viewContract"
       SET "taskId" = $3, "taskBody" = $4, "selectWarnings" = $5::jsonb, "updatedAt" = now()
       WHERE "workspaceId" = $1 AND "viewId" = $2`,
      [
        transactionScope.workspaceId,
        contract.viewId,
        taskId,
        taskBody,
        JSON.stringify(selectWarnings),
      ],
    );
  };

  if (
    contract.status === ViewContractStatus.VALID &&
    selectWarnings.length === 0
  ) {
    if (isDefined(openTask)) {
      await taskRepository.update(openTask.id, {
        status: finalTaskStatuses[0],
        bodyV2: appendLine(
          openTask.bodyV2,
          `Tarea cerrada automáticamente: ${closingReason}.`,
        ),
      });
    }

    return save(contract.taskId, contract.taskBody);
  }

  const { title, body } = buildContent(selectWarnings);

  if (isDefined(openTask)) {
    const isContentChanged = body !== contract.taskBody;

    if (isContentChanged || hasOwnerChanged) {
      await taskRepository.update(openTask.id, {
        ...(isContentChanged && {
          title,
          bodyV2: transformRichTextValue({ markdown: body }),
        }),
        ...(hasOwnerChanged && { assigneeId }),
      });
    }

    return save(openTask.id, body);
  }

  if (!isTransition && !isDefined(newSelectWarning)) {
    return save(contract.taskId, contract.taskBody);
  }

  const taskId = await createViewContractTask({
    transactionScope,
    title,
    body,
    ownerWorkspaceMemberId: assigneeId,
  });

  return save(taskId, body);
};
