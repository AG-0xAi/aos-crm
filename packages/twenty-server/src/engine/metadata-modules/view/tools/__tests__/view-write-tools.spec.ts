import { Test } from '@nestjs/testing';

import {
  FieldMetadataType,
  ViewType,
  ViewVisibility,
} from 'twenty-shared/types';

import { WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { CompleteViewUpsertService } from 'src/engine/metadata-modules/view/tools/services/complete-view-upsert.service';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { ViewToolConfigurationService } from 'src/engine/metadata-modules/view/tools/services/view-tool-configuration.service';
import { ViewToolIdentifierService } from 'src/engine/metadata-modules/view/tools/services/view-tool-identifier.service';
import { GetViewTool } from 'src/engine/metadata-modules/view/tools/get-view.tool';
import { UpdateViewTool } from 'src/engine/metadata-modules/view/tools/update-view.tool';
import { UpsertCompleteViewTool } from 'src/engine/metadata-modules/view/tools/upsert-complete-view.tool';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';

const VIEW_ID = 'c1f4b2a0-7d3e-4a8b-9c1d-2e3f4a5b6c7d';
const STAGE_ID = 'e3b6d4c2-9f5a-4cad-9e3f-4a5b6c7d8e9f';
const NAME_ID = 'd2a5c3b1-8e4f-4b9c-8d2e-3f4a5b6c7d8e';
const UNKNOWN_ID = 'a5d8f6e4-1b7c-4ecf-b05b-6c7d8e9fa0b1';

const view = {
  id: VIEW_ID,
  name: 'Pipeline',
  objectMetadataId: 'opportunity-id',
  type: ViewType.KANBAN,
  icon: 'IconList',
  visibility: ViewVisibility.WORKSPACE,
  mainGroupByFieldMetadataId: STAGE_ID,
  viewGroups: [
    { id: 'won', fieldValue: 'WON', position: 1, isVisible: true },
    { id: 'new', fieldValue: 'NEW', position: 0, isVisible: true },
    { id: 'hidden', fieldValue: 'LOST', position: 2, isVisible: false },
  ],
};

const field = (id: string, name: string, type: FieldMetadataType) => ({
  id,
  name,
  type,
  objectMetadataId: 'opportunity-id',
});

const setUp = async (existingView: object = view) => {
  const viewService = {
    findById: jest.fn().mockResolvedValue(existingView),
    findByIdWithRelations: jest.fn().mockResolvedValue(existingView),
  };
  const upsertCompleteView = jest.fn().mockResolvedValue(existingView);

  const module = await Test.createTestingModule({
    providers: [
      GetViewTool,
      UpdateViewTool,
      UpsertCompleteViewTool,
      ViewToolAccessService,
      ViewToolConfigurationService,
      ViewToolIdentifierService,
      { provide: ViewService, useValue: viewService },
      {
        provide: ViewContractService,
        useValue: { findByViewId: jest.fn().mockResolvedValue(null) },
      },
      {
        provide: CompleteViewUpsertService,
        useValue: { upsertCompleteView },
      },
      {
        provide: WorkspaceManyOrAllFlatEntityMapsCacheService,
        useValue: {
          getOrRecomputeManyOrAllFlatEntityMaps: jest.fn().mockResolvedValue({
            flatFieldMetadataMaps: {
              byUniversalIdentifier: {
                stage: field(STAGE_ID, 'stage', FieldMetadataType.SELECT),
                name: field(NAME_ID, 'name', FieldMetadataType.TEXT),
              },
              universalIdentifierById: {
                [STAGE_ID]: 'stage',
                [NAME_ID]: 'name',
              },
            },
          }),
        },
      },
    ],
  }).compile();

  const run = async (
    tool:
      | typeof GetViewTool
      | typeof UpdateViewTool
      | typeof UpsertCompleteViewTool,
    input: object,
  ) => {
    const instance = module.get<UpsertCompleteViewTool>(tool as never);

    return instance.execute({
      input: await instance.inputSchema.parseAsync({ id: VIEW_ID, ...input }),
      context: { workspaceId: 'workspace-id' } as never,
    });
  };

  return { run, upsertCompleteView };
};

describe('view write tools', () => {
  it.each([UpsertCompleteViewTool, UpdateViewTool])(
    'should return from %p exactly what get_view reads',
    async (tool) => {
      const { run, upsertCompleteView } = await setUp();

      const written = await run(tool, { mainGroupByFieldName: 'stage' });

      expect(upsertCompleteView).toHaveBeenCalledWith(
        expect.objectContaining({ mainGroupByFieldMetadataId: STAGE_ID }),
      );
      expect(written.result).toEqual((await run(GetViewTool, {})).result);
      expect(written.result).toMatchObject({
        mainGroupByFieldName: 'stage',
        groups: [{ fieldValue: 'NEW' }, { fieldValue: 'WON' }],
      });
    },
  );

  it.each([
    {
      input: { mainGroupByFieldName: 'nope' },
      error: 'Field "nope" not found',
    },
    {
      input: { mainGroupByFieldName: 'name' },
      error: 'cannot be used as a group-by field',
    },
    {
      input: { sorts: [{ fieldMetadataId: UNKNOWN_ID }] },
      error: `Field "${UNKNOWN_ID}" not found`,
    },
    {
      input: { visibility: ViewVisibility.UNLISTED },
      error: 'cannot be made UNLISTED',
    },
    {
      input: { mainGroupByFieldMetadataId: STAGE_ID },
      error: 'Unrecognized key',
    },
  ])('should refuse $input and write nothing', async ({ input, error }) => {
    const { run, upsertCompleteView } = await setUp();

    await expect(run(UpdateViewTool, input)).rejects.toThrow(error);
    expect(upsertCompleteView).not.toHaveBeenCalled();
  });

  it('should refuse to change the type of a view tools cannot create', async () => {
    const { run, upsertCompleteView } = await setUp({
      ...view,
      type: ViewType.FIELDS_WIDGET,
    });

    await expect(
      run(UpdateViewTool, { type: ViewType.TABLE }),
    ).rejects.toMatchObject({ code: 'INVALID_VIEW_DATA' });
    expect(upsertCompleteView).not.toHaveBeenCalled();
  });
});
