import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { createOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/create-one-field-metadata.util';
import { deleteOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/delete-one-field-metadata.util';
import { updateOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/update-one-field-metadata.util';
import { findViewGroups } from 'test/integration/metadata/suites/view-group/utils/find-view-groups.util';
import { updateOneView } from 'test/integration/metadata/suites/view/utils/update-one-view.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import {
  generateYCombinatorAdminApiKeyToken,
  revokeYCombinatorAdminApiKeys,
} from 'test/integration/utils/generate-ycombinator-admin-api-key-token.util';
import { FieldMetadataType } from 'twenty-shared/types';

const STAGES = ['NEW', 'SCREENING', 'MEETING', 'PROPOSAL', 'CUSTOMER'];

type ViewConfiguration = {
  id: string;
  objectMetadataId: string;
  type: string;
  mainGroupByFieldName: string | null;
  groups: { fieldValue: string }[];
};

const run = async (
  toolName: string,
  toolArguments: Record<string, unknown>,
  token?: string,
) => {
  const output = await executeToolThroughMcp<ViewConfiguration>({
    toolName,
    toolArguments,
    token,
  });

  expect(output.error).toBeUndefined();

  return output.result as ViewConfiguration;
};

const readView = (id: string) => run('get_view', { id });

const storedGroupValues = async (viewId: string) => {
  const {
    data: { getViewGroups },
  } = await findViewGroups({
    viewId,
    gqlFields: 'fieldValue position',
    expectToFail: false,
  });

  return [...getViewGroups]
    .sort((a, b) => a.position - b.position)
    .map(({ fieldValue }) => fieldValue);
};

describe('MCP view configuration (integration)', () => {
  let viewId: string;
  let priorityFieldId: string;

  beforeAll(async () => {
    const table = await run('upsert_complete_view', {
      objectNameSingular: 'opportunity',
      name: 'View configuration probe',
      contract: buildViewContract(),
    });

    const {
      data: { createOneField },
    } = await createOneFieldMetadata<typeof FieldMetadataType.SELECT>({
      expectToFail: false,
      input: {
        objectMetadataId: table.objectMetadataId,
        type: FieldMetadataType.SELECT,
        name: 'viewProbePriority',
        label: 'View Probe Priority',
        isLabelSyncedWithName: true,
        options: [
          { label: 'High', value: 'HIGH', color: 'red', position: 0 },
          { label: 'Low', value: 'LOW', color: 'blue', position: 1 },
        ],
      },
      gqlFields: 'id',
    });

    priorityFieldId = createOneField.id;

    await run('delete_view', { id: table.id });

    viewId = (
      await run('upsert_complete_view', {
        objectNameSingular: 'opportunity',
        name: 'View configuration pipeline',
        type: 'KANBAN',
        mainGroupByFieldName: 'viewProbePriority',
        fields: [{ fieldName: 'name' }],
        contract: buildViewContract(),
      })
    ).id;
  });

  afterAll(async () => {
    await executeToolThroughMcp({
      toolName: 'delete_view',
      toolArguments: { id: viewId },
    });
    await updateOneFieldMetadata({
      expectToFail: false,
      input: {
        idToUpdate: priorityFieldId,
        updatePayload: { isActive: false },
      },
    });
    await deleteOneFieldMetadata({
      expectToFail: false,
      input: { idToDelete: priorityFieldId },
    });
    await revokeYCombinatorAdminApiKeys();
  });

  // R1.1 and R3.1
  it('should regroup an existing kanban by stage and return what get_view reads', async () => {
    const written = await run('upsert_complete_view', {
      id: viewId,
      mainGroupByFieldName: 'stage',
    });

    expect(written).toEqual(await readView(viewId));
    expect(written.mainGroupByFieldName).toBe('stage');
    expect(written.groups.map(({ fieldValue }) => fieldValue)).toEqual(STAGES);
    expect(await storedGroupValues(viewId)).toEqual(STAGES);
  });

  // R2.1
  it('should write and read back the rest of the configuration', async () => {
    const written = await run('update_view', {
      id: viewId,
      icon: 'IconStar',
      kanbanAggregateOperation: 'SUM',
      kanbanAggregateOperationFieldName: 'amount',
      fields: [{ fieldName: 'name' }, { fieldName: 'amount', size: 220 }],
      filters: [{ fieldName: 'name', operand: 'CONTAINS', value: 'acme' }],
      sorts: [
        { fieldName: 'closeDate', direction: 'DESC' },
        { fieldName: 'name' },
      ],
    });

    expect(written).toEqual(await readView(viewId));
    expect(written).toMatchObject({
      id: viewId,
      name: 'View configuration pipeline',
      type: 'KANBAN',
      icon: 'IconStar',
      visibility: 'WORKSPACE',
      mainGroupByFieldName: 'stage',
      kanbanAggregateOperation: 'SUM',
      kanbanAggregateOperationFieldName: 'amount',
      calendarLayout: null,
      calendarFieldName: null,
      calendarEndFieldName: null,
      fields: [
        { fieldName: 'name', position: 0, isVisible: true, size: 150 },
        { fieldName: 'amount', position: 1, isVisible: true, size: 220 },
      ],
      filters: [{ fieldName: 'name', operand: 'CONTAINS', value: 'acme' }],
      sorts: [
        { fieldName: 'closeDate', direction: 'DESC' },
        { fieldName: 'name', direction: 'ASC' },
      ],
    });
  });

  it('should change the type to a calendar and apply the calendar fields', async () => {
    const written = await run('update_view', {
      id: viewId,
      type: 'CALENDAR',
      calendarLayout: 'MONTH',
      calendarFieldName: 'closeDate',
    });

    expect(written).toEqual(await readView(viewId));
    expect(written).toMatchObject({
      type: 'CALENDAR',
      calendarLayout: 'MONTH',
      calendarFieldName: 'closeDate',
    });
  });

  // R1.2
  it.each([
    {
      change: { mainGroupByFieldName: 'unknownField' },
      error: 'Field "unknownField" not found',
    },
    {
      change: { mainGroupByFieldName: 'name' },
      error: 'cannot be used as a group-by field',
    },
    {
      change: { name: 'Renamed', fields: [{ fieldName: 'unknownField' }] },
      error: 'Field "unknownField" not found',
    },
    {
      change: {
        name: 'Renamed',
        type: 'CALENDAR',
        calendarFieldName: 'name',
      },
      error: 'cannot be used as a calendar field',
    },
    {
      change: { name: 'Renamed', unknownProperty: true },
      error: 'unknownProperty',
    },
  ])(
    'should refuse $change and leave the view unchanged',
    async ({ change, error }) => {
      const before = await readView(viewId);

      for (const toolName of ['upsert_complete_view', 'update_view']) {
        const output = await executeToolThroughMcp({
          toolName,
          toolArguments: { id: viewId, ...change },
        });

        expect(output.success).toBe(false);
        expect(output.error).toContain(error);
      }

      expect(await readView(viewId)).toEqual(before);
    },
  );

  // R4.1
  it('should not let another workspace read or write the view', async () => {
    const before = await readView(viewId);
    const tokens = [
      await generateYCombinatorAdminAccessToken(),
      await generateYCombinatorAdminApiKeyToken(),
    ];

    for (const token of tokens) {
      for (const { toolName, toolArguments } of [
        { toolName: 'get_view', toolArguments: {} },
        { toolName: 'update_view', toolArguments: { name: 'tampered' } },
        {
          toolName: 'upsert_complete_view',
          toolArguments: { mainGroupByFieldName: 'stage' },
        },
      ]) {
        const output = await executeToolThroughMcp({
          toolName,
          toolArguments: { id: viewId, ...toolArguments },
          token,
        });

        expect(output).toMatchObject({
          success: false,
          error:
            toolName === 'get_view'
              ? `View with id ${viewId} not found`
              : `VIEW_NOT_FOUND: View with id ${viewId} not found`,
        });
      }
    }

    expect(await readView(viewId)).toEqual(before);
  });
});

describe('MCP view configuration of standard and table views (integration)', () => {
  let standardViewId: string;
  let customViewId: string;

  beforeAll(async () => {
    const output = await executeToolThroughMcp<{
      views: { id: string; name: string; type: string }[];
    }>({
      toolName: 'get_views',
      toolArguments: { objectNameSingular: 'opportunity' },
    });

    const standardView = output.result?.views.find(
      ({ name, type }) => name.startsWith('All ') && type === 'TABLE',
    );

    expect(standardView).toBeDefined();
    standardViewId = standardView!.id;

    customViewId = (
      await run('upsert_complete_view', {
        objectNameSingular: 'opportunity',
        name: 'View configuration table probe',
        contract: buildViewContract(),
      })
    ).id;
  });

  afterAll(async () => {
    await updateOneView({
      viewId: standardViewId,
      input: { id: standardViewId, mainGroupByFieldMetadataId: null },
      expectToFail: false,
    });
    await executeToolThroughMcp({
      toolName: 'delete_view',
      toolArguments: { id: customViewId },
    });
  });

  it.each(['standard', 'custom'])(
    'should refuse an incomplete type change on a %s table view',
    async (kind) => {
      const id = kind === 'standard' ? standardViewId : customViewId;
      const before = await readView(id);

      for (const { change, error } of [
        {
          change: { type: 'KANBAN' },
          error: 'Kanban view must have a main group by field',
        },
        {
          change: { type: 'CALENDAR' },
          error: 'Calendar view must have a calendar layout',
        },
        {
          change: { type: 'CALENDAR', calendarLayout: 'MONTH' },
          error: 'Calendar view must have a calendar field',
        },
        {
          change: { type: 'CALENDAR', calendarFieldName: 'closeDate' },
          error: 'Calendar view must have a calendar layout',
        },
      ]) {
        for (const toolName of ['upsert_complete_view', 'update_view']) {
          const output = await executeToolThroughMcp({
            toolName,
            toolArguments: { id, ...change },
          });

          expect(output.success).toBe(false);
          expect(output.error).toContain('INVALID_VIEW_DATA');
          expect(output.error).toContain(error);
        }

        expect(await readView(id)).toEqual(before);
      }
    },
  );

  it('should regroup a standard view and read the effective group-by back', async () => {
    const written = await run('upsert_complete_view', {
      id: standardViewId,
      mainGroupByFieldName: 'stage',
    });

    expect(written).toEqual(await readView(standardViewId));
    expect(written.mainGroupByFieldName).toBe('stage');
    expect(written.groups.map(({ fieldValue }) => fieldValue)).toEqual(STAGES);
  });
});
