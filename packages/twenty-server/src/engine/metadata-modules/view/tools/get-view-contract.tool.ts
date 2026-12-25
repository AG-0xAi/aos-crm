import { ToolCategory } from 'twenty-shared/ai';
import { isDefined } from 'twenty-shared/utils';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { fromViewContractToToolOutput } from 'src/engine/metadata-modules/view/tools/utils/from-view-contract-to-tool-output.util';
import { toCodedViewError } from 'src/engine/metadata-modules/view/tools/utils/to-coded-view-error.util';

const getViewContractInputSchema = z.object({
  viewId: z.uuid().describe('View ID (see get_views)'),
});

@DefineTool({
  name: 'get_view_contract',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [],
  description:
    'Read the contract of one view: purpose, universe, source of each field, events that update it, responsible, owner, expected freshness and status. The contract is null when the view has none.',
})
export class GetViewContractTool extends BaseTool<
  typeof getViewContractInputSchema
> {
  readonly inputSchema = getViewContractInputSchema;

  constructor(
    private readonly viewToolAccessService: ViewToolAccessService,
    private readonly viewContractService: ViewContractService,
  ) {
    super();
  }

  async execute({
    input,
    context: { workspaceId, userWorkspaceId },
  }: ToolExecuteArgs<typeof getViewContractInputSchema>): Promise<ToolOutput> {
    try {
      const view =
        await this.viewToolAccessService.findViewEditableByUserOrThrow({
          viewId: input.viewId,
          workspaceId,
          userWorkspaceId,
          operation: 'read',
        });
      const contract = await this.viewContractService.findByViewId(view.id, {
        workspaceId,
      });

      return {
        success: true,
        message: isDefined(contract)
          ? `Contract of view "${view.name}" is ${contract.status}`
          : `View "${view.name}" has no contract`,
        result: {
          viewId: view.id,
          viewName: view.name,
          contract: isDefined(contract)
            ? fromViewContractToToolOutput(contract)
            : null,
        },
      };
    } catch (error) {
      throw toCodedViewError(error);
    }
  }
}
