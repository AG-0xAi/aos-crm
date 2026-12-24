import { ViewType, ViewVisibility } from 'twenty-shared/types';
import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';

import { AutomatedTriggerType } from 'src/engine/core-modules/workflow/enums/automated-trigger-type.enum';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { ViewExceptionCode } from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

const workspaceId = 'workspace-id';
const OWNER_ID = 'member-id';
const CALLER_ID = 'caller-member-id';

const contract = {
  purpose: 'Follow open deals',
  universe: {
    objectNameSingular: 'opportunity',
    filterDescription: 'open deals',
  },
  fieldSources: [{ fieldName: 'stage', source: 'AGENT' }],
  events: [],
  responsible: { type: 'SKILL', reference: 'crm-hygiene' },
  ownerWorkspaceMemberId: OWNER_ID,
  expectedFreshnessDays: 7,
} as unknown as ViewContractInput;

const toMaps = (entities: { id: string }[]) => ({
  byUniversalIdentifier: Object.fromEntries(
    entities.map((entity) => [entity.id, entity]),
  ),
  universalIdentifierById: Object.fromEntries(
    entities.map(({ id }) => [id, id]),
  ),
  universalIdentifiersByApplicationId: {},
});

const buildView = (id: string, overrides: object = {}) => ({
  id,
  name: 'Pipeline',
  objectMetadataId: 'opportunity-id',
  visibility: ViewVisibility.WORKSPACE,
  applicationUniversalIdentifier: 'custom',
  isSystemSideEffect: false,
  isActive: true,
  deletedAt: null,
  overrides: null,
  ...overrides,
});

const buildAgent = (id: string, triggers: object[]) => ({
  id,
  name: `${id}-name`,
  label: `${id} label`,
  deletedAt: null,
  triggers,
});

const buildWorkflowTrigger = (
  workflowId: string,
  type: AutomatedTriggerType,
  settings: object,
) => ({ workflowId, applicationId: 'custom', type, settings });

const setUp = ({
  existingContract = null,
  lockedContract = existingContract,
  tasks = [],
}: {
  existingContract?: object | null;
  lockedContract?: object | null;
  tasks?: object[];
} = {}) => {
  const executeRawQuery = jest.fn(
    async (sql: string, _parameters: unknown[]) =>
      sql.includes('FOR UPDATE') && lockedContract ? [lockedContract] : [],
  );
  const insert = jest.fn().mockResolvedValue(undefined);
  const update = jest.fn().mockResolvedValue(undefined);
  const find = jest.fn().mockResolvedValue(tasks);
  const caches = {
    flatViewMaps: toMaps([
      buildView('team-view'),
      buildView('unlisted-view', { visibility: ViewVisibility.UNLISTED }),
      buildView('unlisted-widget-view', {
        visibility: ViewVisibility.UNLISTED,
        type: ViewType.TABLE_WIDGET,
      }),
      buildView('standard-view', {
        applicationUniversalIdentifier:
          TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
      }),
      buildView('engine-view', { isSystemSideEffect: true }),
    ]),
    flatObjectMetadataMaps: toMaps([
      { id: 'opportunity-id', nameSingular: 'opportunity' } as never,
    ]),
    flatFieldMetadataMaps: toMaps([
      {
        id: 'stage-id',
        name: 'stage',
        objectMetadataId: 'opportunity-id',
      } as never,
      { id: 'city-id', name: 'city', objectMetadataId: 'company-id' } as never,
    ]),
    flatWorkspaceMemberMaps: {
      byId: { [OWNER_ID]: { id: OWNER_ID }, [CALLER_ID]: { id: CALLER_ID } },
      idByUserWorkspaceId: { 'caller-user-workspace': CALLER_ID },
    },
    flatSkillMaps: toMaps([
      { id: 'skill-id', name: 'crm-hygiene', label: 'CRM hygiene' } as never,
    ]),
    flatAgentMaps: toMaps([
      buildAgent('active-agent', [
        {
          type: 'DATABASE_EVENT',
          isActive: true,
          settings: { eventName: 'opportunity.*' },
        },
      ]),
      buildAgent('paused-agent', [
        {
          type: 'DATABASE_EVENT',
          isActive: false,
          settings: { eventName: 'note.created' },
        },
      ]),
      buildAgent('cron-agent', [
        { type: 'CRON', isActive: true, settings: { pattern: '0 9 * * 1' } },
      ]),
    ]),
    flatWorkflowMaps: toMaps([
      { id: 'event-workflow', name: 'On company', workspaceWorkflowId: null },
      { id: 'cron-workflow', name: 'Daily', workspaceWorkflowId: 'legacy-id' },
      { id: 'draft-workflow', name: 'Draft', workspaceWorkflowId: null },
    ] as never),
    workflowAutomatedTriggerMaps: {
      byWorkflowId: {
        'event-workflow': buildWorkflowTrigger(
          'event-workflow',
          AutomatedTriggerType.DATABASE_EVENT,
          { eventName: 'company.updated' },
        ),
        'cron-workflow': buildWorkflowTrigger(
          'cron-workflow',
          AutomatedTriggerType.CRON,
          { pattern: '0 9 * * *' },
        ),
      },
    },
  };

  const service = new ViewContractService(
    { findOneBy: jest.fn().mockResolvedValue(existingContract) } as never,
    { getOrRecompute: jest.fn().mockResolvedValue(caches) } as never,
    {
      executeInWorkspaceContext: (work: () => unknown) => work(),
      runInWorkspaceTransaction: (work: (scope: object) => unknown) =>
        work({
          workspaceId,
          executeRawQuery,
          getRepository: () => ({ insert, find, update }),
        }),
    } as never,
  );

  return { service, executeRawQuery, insert, find, update };
};

describe('ViewContractService', () => {
  describe('assertViewCanBeSaved', () => {
    const save = (
      args: Partial<Parameters<ViewContractService['assertViewCanBeSaved']>[0]>,
      existingContract?: object,
    ) =>
      setUp({ existingContract }).service.assertViewCanBeSaved({
        workspaceId,
        isContractRequired: true,
        ...args,
      });

    it.each([
      { title: 'a new view', args: { objectMetadataId: 'opportunity-id' } },
      {
        title: 'a new view of an index type',
        args: { objectMetadataId: 'opportunity-id', type: ViewType.KANBAN },
      },
      {
        title: 'a widget view that becomes a shared table',
        args: {
          viewId: 'unlisted-widget-view',
          visibility: ViewVisibility.WORKSPACE,
          type: ViewType.TABLE,
        },
      },
      {
        title: 'an unlisted view that becomes a team view',
        args: {
          viewId: 'unlisted-view',
          visibility: ViewVisibility.WORKSPACE,
        },
      },
    ])('should refuse $title without a contract', async ({ args }) => {
      await expect(save(args)).rejects.toMatchObject({
        code: ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
        message: expect.stringContaining(
          'Missing: purpose, universe, fieldSources, events, responsible, ownerWorkspaceMemberId',
        ),
      });
    });

    it.each([
      { viewId: 'team-view' },
      { viewId: 'team-view', visibility: ViewVisibility.WORKSPACE },
      { type: ViewType.TABLE_WIDGET },
      {
        viewId: 'unlisted-widget-view',
        visibility: ViewVisibility.WORKSPACE,
      },
      { viewId: 'unlisted-view' },
      { viewId: 'team-view', visibility: ViewVisibility.UNLISTED },
      { viewId: 'standard-view' },
      { viewId: 'engine-view' },
      { visibility: ViewVisibility.UNLISTED },
      { viewId: 'team-view', isContractRequired: false },
    ])('should let %p through', async (args) => {
      await expect(save(args)).resolves.toBeUndefined();
    });

    it('should let a team view that already has a contract through', async () => {
      await expect(
        save({ viewId: 'team-view' }, { id: 'contract-id' }),
      ).resolves.toBeUndefined();
    });

    it('should let a view that kept its contract be shared again', async () => {
      await expect(
        save(
          { viewId: 'unlisted-view', visibility: ViewVisibility.WORKSPACE },
          { id: 'contract-id' },
        ),
      ).resolves.toBeUndefined();
    });

    it('should validate a given contract even when it is not required', async () => {
      await expect(
        save({
          viewId: 'team-view',
          contract: { ...contract, purpose: '' },
          isContractRequired: false,
        }),
      ).rejects.toMatchObject({
        code: ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
      });
    });

    it('should refuse a contract on a view that ends up unlisted', async () => {
      await expect(
        save({
          viewId: 'team-view',
          visibility: ViewVisibility.UNLISTED,
          contract,
        }),
      ).rejects.toMatchObject({ code: ViewExceptionCode.INVALID_VIEW_DATA });
    });
  });

  describe('validateAndUpsert', () => {
    it.each([
      { item: 'purpose', value: '  ' },
      { item: 'purpose', value: undefined },
      { item: 'universe', value: undefined },
      { item: 'fieldSources', value: [] },
      { item: 'events', value: undefined },
      { item: 'responsible', value: undefined },
      { item: 'ownerWorkspaceMemberId', value: undefined },
    ])('should report $item ($value) as missing', async ({ item, value }) => {
      const { service, executeRawQuery } = setUp();

      await expect(
        service.validateAndUpsert(
          'team-view',
          { ...contract, [item]: value },
          { workspaceId },
        ),
      ).rejects.toMatchObject({
        code: ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
        message: `A team view (visibility WORKSPACE) needs a contract. Missing: ${item}`,
      });
      expect(executeRawQuery).not.toHaveBeenCalled();
    });

    it.each([
      { ownerWorkspaceMemberId: undefined, savedOwnerId: CALLER_ID },
      { ownerWorkspaceMemberId: OWNER_ID, savedOwnerId: OWNER_ID },
    ])(
      'should save $savedOwnerId as owner when the contract names $ownerWorkspaceMemberId',
      async ({ ownerWorkspaceMemberId, savedOwnerId }) => {
        const { service, executeRawQuery, insert } = setUp();

        await service.validateAndUpsert(
          'team-view',
          {
            ...contract,
            ownerWorkspaceMemberId,
            events: [{ eventName: 'proposal sent', fieldNames: ['stage'] }],
          },
          { workspaceId, userWorkspaceId: 'caller-user-workspace' },
        );

        expect(executeRawQuery.mock.calls[1][1]).toContain(savedOwnerId);
        expect(insert).toHaveBeenCalledWith(
          expect.objectContaining({ assigneeId: savedOwnerId }),
        );
      },
    );

    it('should still ask for the owner when the caller is not a member', async () => {
      await expect(
        setUp().service.validateAndUpsert(
          'team-view',
          { ...contract, ownerWorkspaceMemberId: undefined },
          { workspaceId, userWorkspaceId: 'user-who-left' },
        ),
      ).rejects.toMatchObject({
        message: expect.stringMatching(/Missing: ownerWorkspaceMemberId$/),
      });
    });

    it.each([
      {
        item: 'the field',
        overrides: { fieldSources: [{ fieldName: 'nope', source: 'MANUAL' }] },
        text: 'The field "{fieldName}" does not exist',
        values: { fieldName: 'nope' },
      },
      {
        item: 'the owner',
        overrides: { ownerWorkspaceMemberId: 'stranger' },
        text: 'The owner is not a member',
      },
      {
        item: 'who keeps the view up to date',
        overrides: { responsible: { type: 'AGENT', reference: 'nobody' } },
        text: 'that keeps the view up to date does not exist',
      },
      {
        item: 'the event',
        overrides: {
          events: [
            {
              eventName: 'company.updated',
              fieldNames: ['stage'],
              responsible: { type: 'WORKFLOW', reference: 'ghost' },
            },
          ],
        },
        text: 'that reacts to "{eventName}" does not exist',
        values: { eventName: 'company.updated' },
      },
    ])(
      'should tell the user that $item was refused',
      async ({ overrides, text, values }) => {
        await expect(
          setUp().service.validateAndUpsert(
            'team-view',
            { ...contract, ...overrides } as ViewContractInput,
            { workspaceId },
          ),
        ).rejects.toMatchObject({
          userFriendlyMessage: {
            message: expect.stringContaining(text),
            ...(values ? { values } : {}),
          },
        });
      },
    );

    it('should report every wrong reference at once', async () => {
      const { service, executeRawQuery } = setUp();

      await expect(
        service.validateAndUpsert(
          'team-view',
          {
            ...contract,
            fieldSources: [{ fieldName: 'city', source: 'MANUAL' as never }],
            events: [
              {
                eventName: 'company.updated',
                fieldNames: ['nope'],
                responsible: { type: 'WORKFLOW', reference: 'ghost' },
              },
            ],
            responsible: { type: 'AGENT', reference: 'nobody' },
            ownerWorkspaceMemberId: 'stranger',
          },
          { workspaceId },
        ),
      ).rejects.toMatchObject({
        code: ViewExceptionCode.INVALID_VIEW_DATA,
        message:
          'The view contract is not valid: field "city" does not exist on "opportunity"; field "nope" does not exist on "opportunity"; owner stranger is not a member of the workspace; agent "nobody" does not exist; workflow "ghost" does not exist',
      });
      expect(executeRawQuery).not.toHaveBeenCalled();
    });

    it.each([
      { eventName: 'company.updated', isActive: true },
      { eventName: 'company.created', isActive: false },
      { eventName: 'opportunity.updated', isActive: true },
      { eventName: 'note.created', isActive: false },
      { eventName: 'proposal sent', isActive: false },
      {
        eventName: 'company.updated',
        responsible: { type: 'WORKFLOW', reference: 'On company' },
        isActive: true,
      },
      {
        eventName: 'company.updated',
        responsible: { type: 'WORKFLOW', reference: 'Draft' },
        isActive: false,
      },
      {
        eventName: 'company.updated',
        responsible: { type: 'AGENT', reference: 'active-agent' },
        isActive: false,
      },
      {
        eventName: 'opportunity.updated',
        responsible: { type: 'AGENT', reference: 'active-agent-name' },
        isActive: true,
      },
      {
        eventName: 'note.created',
        responsible: { type: 'AGENT', reference: 'paused-agent' },
        isActive: false,
      },
      {
        eventName: 'proposal sent',
        responsible: { type: 'WORKFLOW', reference: 'legacy-id' },
        isActive: true,
      },
      {
        eventName: 'proposal sent',
        responsible: { type: 'AGENT', reference: 'cron-agent label' },
        isActive: true,
      },
      {
        eventName: 'payment received',
        responsible: { type: 'INTEGRATION', reference: 'odoo' },
        isActive: true,
      },
    ])(
      'should find $eventName by $responsible active: $isActive',
      async ({ eventName, responsible, isActive }) => {
        const { service, executeRawQuery, insert } = setUp();

        const result = await service.validateAndUpsert(
          'team-view',
          {
            ...contract,
            events: [
              { eventName, fieldNames: ['stage'], responsible } as never,
            ],
          },
          { workspaceId },
        );

        const status = isActive
          ? ViewContractStatus.VALID
          : ViewContractStatus.INCOMPLETE;

        expect(result).toEqual({
          status,
          missingTriggers: isActive ? [] : [eventName],
        });
        expect(executeRawQuery).toHaveBeenLastCalledWith(
          expect.stringContaining('INSERT INTO "core"."viewContract"'),
          expect.arrayContaining([status]),
        );
        expect(insert).toHaveBeenCalledTimes(isActive ? 0 : 1);
      },
    );

    it('should create one task for the owner that names the view and the events', async () => {
      const { service, insert } = setUp();

      await service.validateAndUpsert(
        'team-view',
        {
          ...contract,
          events: [
            { eventName: 'proposal sent', fieldNames: [] },
            { eventName: 'note.created', fieldNames: [] },
            { eventName: 'note.created', fieldNames: ['stage'] },
          ],
        },
        { workspaceId },
      );

      expect(insert).toHaveBeenCalledTimes(1);
      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({
          title:
            'Completa el contrato de la vista «Pipeline»: sin disparador activo para proposal sent, note.created',
          assigneeId: OWNER_ID,
          status: 'TODO',
        }),
      );
    });

    describe('when the same triggers are still missing', () => {
      const save = (
        service: ViewContractService,
        eventNames: string[],
        overrides: object = {},
      ) =>
        service.validateAndUpsert(
          'team-view',
          {
            ...contract,
            events: eventNames.map((eventName) => ({
              eventName,
              fieldNames: [],
            })),
            ...overrides,
          },
          { workspaceId },
        );

      const buildSavedTask = async (overrides: object = {}) => {
        const { service, insert } = setUp();

        await save(service, ['proposal sent', 'note.created']);

        return { id: 'task-id', ...insert.mock.calls[0][0], ...overrides };
      };

      it.each([
        { status: 'TODO', eventNames: ['proposal sent', 'note.created'] },
        {
          status: 'IN_PROGRESS',
          eventNames: ['note.created', 'proposal sent'],
        },
        { status: null, eventNames: ['proposal sent', 'note.created'] },
      ])(
        'should reuse the $status task for $eventNames',
        async ({ status, eventNames }) => {
          const { service, insert, find, update } = setUp({
            existingContract: { ownerWorkspaceMemberId: OWNER_ID },
            tasks: [await buildSavedTask({ status })],
          });

          await save(service, eventNames);

          expect(find.mock.calls[0][0].where.bodyV2.markdown.value).toBe(
            '%team-view%',
          );
          expect(insert).not.toHaveBeenCalled();
          expect(update).not.toHaveBeenCalled();
        },
      );

      it.each([
        { title: 'is done', task: { status: 'DONE' }, eventNames: undefined },
        { title: 'names other events', eventNames: ['proposal sent'] },
        { title: 'has no body', task: { bodyV2: null } },
      ])(
        'should create a task when the existing one $title',
        async ({ task, eventNames }) => {
          const { service, insert } = setUp({
            existingContract: { ownerWorkspaceMemberId: OWNER_ID },
            tasks: [await buildSavedTask(task)],
          });

          await save(service, eventNames ?? ['proposal sent', 'note.created']);

          expect(insert).toHaveBeenCalledTimes(1);
        },
      );

      it('should hand the open task to the new owner of the contract', async () => {
        const { service, insert, update } = setUp({
          existingContract: { ownerWorkspaceMemberId: 'previous-owner' },
          tasks: [await buildSavedTask({ assigneeId: 'previous-owner' })],
        });

        await save(service, ['proposal sent', 'note.created']);

        expect(insert).not.toHaveBeenCalled();
        expect(update).toHaveBeenCalledWith('task-id', {
          assigneeId: OWNER_ID,
        });
      });

      it('should compare with the owner an overlapping save has just written', async () => {
        const { service, update } = setUp({
          existingContract: { ownerWorkspaceMemberId: OWNER_ID },
          lockedContract: { ownerWorkspaceMemberId: 'overlapping-owner' },
          tasks: [await buildSavedTask({ assigneeId: 'overlapping-owner' })],
        });

        await save(service, ['proposal sent', 'note.created']);

        expect(update).toHaveBeenCalledWith('task-id', {
          assigneeId: OWNER_ID,
        });
      });
    });
  });
});
