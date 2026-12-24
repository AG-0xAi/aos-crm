import { ToolCategory } from 'twenty-shared/ai';
import { PermissionFlagType } from 'twenty-shared/constants';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import { viewContractInputSchema } from 'src/engine/metadata-modules/view/schemas/view-contract-input.schema';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { toCodedViewError } from 'src/engine/metadata-modules/view/tools/utils/to-coded-view-error.util';

const setViewContractInputSchema = z.object({
  viewId: z.uuid().describe('View ID (see get_views)'),
  contract: viewContractInputSchema.describe(
    'The full contract. It replaces the existing one, so send its current owner too if it should not change.',
  ),
});

@DefineTool({
  name: 'set_view_contract',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [PermissionFlagType.VIEWS],
  description:
    'Set or replace the contract of an existing team view. Returns its status: VALID, or INCOMPLETE with the events that have no active trigger, in which case the owner gets a task.',
})
export class SetViewContractTool extends BaseTool<
  typeof setViewContractInputSchema
> {
  readonly inputSchema = setViewContractInputSchema;

  constructor(
    private readonly viewToolAccessService: ViewToolAccessService,
    private readonly viewContractService: ViewContractService,
  ) {
    super();
  }

  async execute({
    input,
    context: { workspaceId, userWorkspaceId },
  }: ToolExecuteArgs<typeof setViewContractInputSchema>): Promise<ToolOutput> {
    try {
      const view =
        await this.viewToolAccessService.findViewEditableByUserOrThrow({
          viewId: input.viewId,
          workspaceId,
          userWorkspaceId,
          operation: 'update',
        });
      const { status, missingTriggers } =
        await this.viewContractService.validateAndUpsert(
          view.id,
          input.contract,
          { workspaceId, userWorkspaceId },
        );

      return {
        success: true,
        message: `Contract of view "${view.name}" saved as ${status}`,
        result: { viewId: view.id, status, missingTriggers },
      };
    } catch (error) {
      throw toCodedViewError(error);
    }
  }
}
