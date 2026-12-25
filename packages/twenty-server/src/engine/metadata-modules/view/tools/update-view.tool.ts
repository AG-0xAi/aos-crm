import { ToolCategory } from 'twenty-shared/ai';
import { PermissionFlagType } from 'twenty-shared/constants';
import { z } from 'zod';

import { DefineTool } from 'src/engine/core-modules/tool-provider/decorators/define-tool.decorator';
import { BaseTool } from 'src/engine/core-modules/tool-provider/interfaces/base-tool.interface';
import { type ToolExecuteArgs } from 'src/engine/core-modules/tool-provider/types/tool-execute-args.type';
import { type ToolOutput } from 'src/engine/core-modules/tool/types/tool-output.type';
import {
  upsertCompleteViewInputSchema,
  UpsertCompleteViewTool,
} from 'src/engine/metadata-modules/view/tools/upsert-complete-view.tool';

const updateViewInputSchema = upsertCompleteViewInputSchema.extend({
  id: z.uuid().describe('View ID to update'),
});

@DefineTool({
  name: 'update_view',
  category: ToolCategory.VIEW,
  requiredPermissionFlags: [PermissionFlagType.VIEWS],
  description:
    'Update an existing view. Accepts the same properties as upsert_complete_view (name, icon, type, visibility, group-by, kanban aggregate, calendar, fields, filters, sorts, contract) and returns the resulting configuration. Omitted properties are left untouched. Publishing an UNLISTED view as WORKSPACE requires a contract: send it in the same call unless the view already has one, or the call fails with VIEW_CONTRACT_REQUIRED. So does giving a WORKSPACE view of a *_WIDGET type a type that is not a widget. Any other edit of a view that already is WORKSPACE does not.',
})
export class UpdateViewTool extends BaseTool<typeof updateViewInputSchema> {
  readonly inputSchema = updateViewInputSchema;

  constructor(private readonly upsertCompleteViewTool: UpsertCompleteViewTool) {
    super();
  }

  async execute({
    input,
    context,
  }: ToolExecuteArgs<typeof updateViewInputSchema>): Promise<ToolOutput> {
    return this.upsertCompleteViewTool.execute({ input, context });
  }
}
