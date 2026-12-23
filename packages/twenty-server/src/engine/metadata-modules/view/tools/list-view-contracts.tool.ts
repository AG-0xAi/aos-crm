import { ToolCategory } from 'twenty-shared/ai';
import { isDefined } from 'twenty-shared/utils';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';

const NO_CONTRACT = 'NONE';

const listViewContractsInputSchema = z.object({
  status: z
    .enum([...Object.values(ViewContractStatus), NO_CONTRACT])
    .optional()
    .describe(
      'Only views whose contract has this status. NONE lists the team views without a contract.',
    ),
});

@DefineTool({
  name: 'list_view_contracts',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [],
  description:
    'List the team views with the status and owner of their contract. Standard views are left out unless they have one.',
})
export class ListViewContractsTool extends BaseTool<
  typeof listViewContractsInputSchema
> {
  readonly inputSchema = listViewContractsInputSchema;

  constructor(private readonly viewContractService: ViewContractService) {
    super();
  }

  async execute({
    input,
    context: { workspaceId },
  }: ToolExecuteArgs<
    typeof listViewContractsInputSchema
  >): Promise<ToolOutput> {
    const views = (
      await this.viewContractService.findTeamViewContracts({ workspaceId })
    )
      .map(({ view, contract }) => ({
        viewId: view.id,
        viewName: view.name,
        contractStatus: contract?.status ?? null,
        ownerWorkspaceMemberId: contract?.ownerWorkspaceMemberId ?? null,
      }))
      .filter(
        ({ contractStatus }) =>
          !isDefined(input.status) ||
          (contractStatus ?? NO_CONTRACT) === input.status,
      );

    return {
      success: true,
      message: `Found ${views.length} team view(s)`,
      result: { views },
    };
  }
}
