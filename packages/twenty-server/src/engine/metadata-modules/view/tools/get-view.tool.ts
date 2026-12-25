import { ToolCategory } from 'twenty-shared/ai';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { ViewToolConfigurationService } from 'src/engine/metadata-modules/view/tools/services/view-tool-configuration.service';

const getViewInputSchema = z.object({
  id: z.uuid().describe('View ID (see get_views)'),
});

@DefineTool({
  name: 'get_view',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [],
  description:
    'Read the full configuration of one view: type, visibility, group-by field and visible groups, kanban aggregate, calendar fields, columns, filters, sorts and contract (null when it has none).',
})
export class GetViewTool extends BaseTool<typeof getViewInputSchema> {
  readonly inputSchema = getViewInputSchema;

  constructor(
    private readonly viewToolAccessService: ViewToolAccessService,
    private readonly viewToolConfigurationService: ViewToolConfigurationService,
  ) {
    super();
  }

  async execute({
    input,
    context: { workspaceId, userWorkspaceId },
  }: ToolExecuteArgs<typeof getViewInputSchema>): Promise<ToolOutput> {
    await this.viewToolAccessService.findViewEditableByUserOrThrow({
      viewId: input.id,
      workspaceId,
      userWorkspaceId,
      operation: 'read',
    });

    const view =
      await this.viewToolConfigurationService.getViewConfigurationOrThrow({
        viewId: input.id,
        workspaceId,
      });

    return {
      success: true,
      message: `Configuration of view "${view.name}"`,
      result: view,
    };
  }
}
