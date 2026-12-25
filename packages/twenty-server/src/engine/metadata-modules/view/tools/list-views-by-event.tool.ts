import { ToolCategory } from 'twenty-shared/ai';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';

const listViewsByEventInputSchema = z.object({
  eventName: z
    .string()
    .trim()
    .min(1)
    .describe(
      'Event exactly as contracts declare it (e.g. "opportunity.updated", "proposal sent").',
    ),
});

@DefineTool({
  name: 'list_views_by_event',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [],
  description:
    'List the team views whose contract depends on an event, with the owner of each view and the fields it declares for that event. Use it after an event to know which views must be kept up to date.',
})
export class ListViewsByEventTool extends BaseTool<
  typeof listViewsByEventInputSchema
> {
  readonly inputSchema = listViewsByEventInputSchema;

  constructor(private readonly viewContractService: ViewContractService) {
    super();
  }

  async execute({
    input: { eventName },
    context: { workspaceId },
  }: ToolExecuteArgs<typeof listViewsByEventInputSchema>): Promise<ToolOutput> {
    const views = (
      await this.viewContractService.findByEvent(eventName, { workspaceId })
    ).map(({ view, contract }) => ({
      viewId: view.id,
      viewName: view.name,
      contractStatus: contract.status,
      ownerWorkspaceMemberId: contract.ownerWorkspaceMemberId,
      fieldNames: [
        ...new Set(
          contract.events
            .filter((event) => event.eventName === eventName)
            .flatMap((event) => event.fieldNames),
        ),
      ],
    }));

    return {
      success: true,
      message: `Found ${views.length} view(s) that depend on "${eventName}"`,
      result: { views },
    };
  }
}
