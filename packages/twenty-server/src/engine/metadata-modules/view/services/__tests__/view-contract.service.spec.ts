import { ViewType, ViewVisibility } from 'twenty-shared/types';
import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';

import { AutomatedTriggerType } from 'src/engine/core-modules/workflow/enums/automated-trigger-type.enum';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { ViewExceptionCode } from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

const workspaceId = 'workspace-id';
const OWNER_ID = 'member-id';
const OTHER_OWNER_ID = 'other-member-id';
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
  task = null,
  taskStatuses = [],
}: {
  existingContract?: object | null;
  task?: object | null;
  taskStatuses?: string[];
} = {}) => {
  let row = existingContract as Record<string, unknown> | null;
  const executeRawQuery = jest.fn(
    async (sql: string, parameters: unknown[]) => {
      if (sql.includes('INSERT INTO')) {
        const status = parameters[10];

        row = {
          viewId: parameters[1],
          taskId: null,
          taskBody: null,
          selectWarnings: [],
          ...row,
          ...contract,
          events: JSON.parse(parameters[5] as string),
          ownerWorkspaceMemberId: parameters[7],
          status,
          statusChangedAt:
            row?.status === status ? row?.statusChangedAt : new Date(),
        };
      }

      if (sql.includes('SET "taskId"')) {
        row = {
          ...row,
          taskId: parameters[2],
          taskBody: parameters[3],
          selectWarnings: JSON.parse(parameters[4] as string),
        };
      }

      return sql.includes('FOR UPDATE') && row ? [{ ...row }] : [];
    },
  );
  const insert = jest.fn().mockResolvedValue(undefined);
  const update = jest.fn().mockResolvedValue(undefined);
  const findOneBy = jest.fn().mockResolvedValue(task);
  const caches = {
    flatViewMaps: toMaps([
      buildView('team-view'),
      buildView('unlisted-view', { visibility: ViewVisibility.UNLISTED }),
      buildView('unlisted-widget-view', {
        visibility: ViewVisibility.UNLISTED,
        type: ViewType.TABLE_WIDGET,
      }),
      buildView('team-widget-view', { type: ViewType.TABLE_WIDGET }),
      buildView('standard-view', {
        applicationUniversalIdentifier:
          TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER,
      }),
      buildView('engine-view', { isSystemSideEffect: true }),
    ]),
    flatObjectMetadataMaps: toMaps([
      { id: 'opportunity-id', nameSingular: 'opportunity' } as never,
      { id: 'task-id', nameSingular: 'task' } as never,
    ]),
    flatFieldMetadataMaps: toMaps([
      {
        id: 'stage-id',
        name: 'stage',
        objectMetadataId: 'opportunity-id',
      } as never,
      { id: 'city-id', name: 'city', objectMetadataId: 'company-id' } as never,
      {
        id: 'status-id',
        name: 'status',
        objectMetadataId: 'task-id',
        options: taskStatuses.map((value, position) => ({ value, position })),
      } as never,
    ]),
    flatWorkspaceMemberMaps: {
      byId: {
        [OWNER_ID]: { id: OWNER_ID },
        [OTHER_OWNER_ID]: { id: OTHER_OWNER_ID },
        [CALLER_ID]: { id: CALLER_ID },
      },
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
      {
        id: 'private-workflow',
        name: 'Someone else',
        workspaceWorkflowId: null,
      },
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
          getRepository: () => ({ insert, findOneBy, update }),
        }),
    } as never,
    { get: jest.fn().mockReturnValue(14) } as never,
    {
      getRepository: () => ({
        find: async () =>
          ['event-workflow', 'cron-workflow', 'draft-workflow'].map((id) => ({
            id,
          })),
      }),
    } as never,
  );

  return {
    service,
    executeRawQuery,
    insert,
    update,
    findOneBy,
    getRow: () => row,
  };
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
        title: 'a team widget view that becomes a table',
        args: { viewId: 'team-widget-view', type: ViewType.TABLE },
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

    it('should not list the owner as missing when the caller is a member', async () => {
      await expect(
        save({
          objectMetadataId: 'opportunity-id',
          userWorkspaceId: 'caller-user-workspace',
        }),
      ).rejects.toMatchObject({
        code: ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
        message: expect.stringMatching(
          /Missing: purpose, universe, fieldSources, events, responsible$/,
        ),
      });
    });

    it.each([
      { viewId: 'team-view' },
      { viewId: 'team-widget-view' },
      { viewId: 'team-widget-view', type: ViewType.LIST_WIDGET },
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

    it('should refuse to publish an archived view without a new contract', async () => {
      await expect(
        save(
          { viewId: 'unlisted-view', visibility: ViewVisibility.WORKSPACE },
          { status: ViewContractStatus.ARCHIVED },
        ),
      ).rejects.toMatchObject({
        code: ViewExceptionCode.VIEW_CONTRACT_REQUIRED,
      });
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
        item: 'the expiry date',
        overrides: { expiresOn: '2020-01-01' },
        text: 'The expiry date of the contract has already passed',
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

    it('should refuse a contract that has already expired', async () => {
      jest.useFakeTimers({ now: new Date('2027-07-01T00:00:00.000Z') });

      try {
        const { service, executeRawQuery } = setUp();
        const save = (expiresOn: string) =>
          service.validateAndUpsert(
            'team-view',
            { ...contract, expiresOn },
            { workspaceId },
          );

        await expect(save('2027-06-30')).rejects.toMatchObject({
          code: ViewExceptionCode.INVALID_VIEW_DATA,
          message:
            'The view contract is not valid: expiresOn 2027-06-30 has already passed, move it to a later date or remove it',
        });
        expect(executeRawQuery).not.toHaveBeenCalled();
        await expect(save('2027-07-01')).resolves.toMatchObject({
          status: ViewContractStatus.VALID,
        });
      } finally {
        jest.useRealTimers();
      }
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
        expect(executeRawQuery).toHaveBeenCalledWith(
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
        }),
      );
      // The workspace can have replaced the status options, so the column default decides
      expect(insert.mock.calls[0][0]).not.toHaveProperty('status');
    });

    it('should answer the same for a workflow the caller cannot see and one that does not exist', async () => {
      const { service } = setUp();
      const save = (reference: string) =>
        service.validateAndUpsert(
          'team-view',
          {
            ...contract,
            responsible: { type: 'WORKFLOW', reference },
          } as ViewContractInput,
          { workspaceId },
        );

      await expect(save('Someone else')).rejects.toMatchObject({
        code: ViewExceptionCode.INVALID_VIEW_DATA,
        message:
          'The view contract is not valid: workflow "Someone else" does not exist',
      });
      await expect(save('Missing')).rejects.toMatchObject({
        code: ViewExceptionCode.INVALID_VIEW_DATA,
        message:
          'The view contract is not valid: workflow "Missing" does not exist',
      });
    });

    describe('the task of the contract', () => {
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

      const setUpSaved = async (
        task: object | null = {},
        taskStatuses?: string[],
      ) => {
        const { service, insert, getRow } = setUp();

        await save(service, ['proposal sent', 'note.created']);

        const [createdTask] = insert.mock.calls[0];

        return {
          taskId: createdTask.id,
          ...setUp({
            existingContract: getRow(),
            task: task === null ? null : { ...createdTask, ...task },
            taskStatuses,
          }),
        };
      };

      it.each(['TODO', 'IN_PROGRESS', null])(
        'should leave the %s task alone when nothing changes',
        async (status) => {
          const { service, insert, update, findOneBy, taskId } =
            await setUpSaved({ status });

          await save(service, ['proposal sent', 'note.created']);

          expect(findOneBy).toHaveBeenCalledWith({ id: taskId });
          expect(insert).not.toHaveBeenCalled();
          expect(update).not.toHaveBeenCalled();
        },
      );

      it('should update the open task in place when other events are missing', async () => {
        const { service, insert, update, taskId } = await setUpSaved();

        await save(service, ['proposal sent']);

        expect(insert).not.toHaveBeenCalled();
        expect(update).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledWith(taskId, {
          title:
            'Completa el contrato de la vista «Pipeline»: sin disparador activo para proposal sent',
          bodyV2: expect.objectContaining({
            markdown: expect.not.stringContaining('note.created'),
          }),
        });
      });

      it('should hand the open task to the new owner of the contract', async () => {
        const { service, insert, update, taskId } = await setUpSaved();
        const newContract = { ownerWorkspaceMemberId: OTHER_OWNER_ID };

        await save(service, ['proposal sent', 'note.created'], newContract);

        expect(insert).not.toHaveBeenCalled();
        expect(update).toHaveBeenCalledWith(taskId, {
          assigneeId: OTHER_OWNER_ID,
        });
      });

      it('should close the open task, keep its text and say why when the contract becomes VALID', async () => {
        const { service, update, taskId } = await setUpSaved({
          bodyV2: { markdown: 'A note of the owner', tiptap: null },
        });

        await save(service, []);

        expect(update).toHaveBeenCalledWith(taskId, {
          status: 'DONE',
          bodyV2: expect.objectContaining({
            markdown: expect.stringMatching(
              /^A note of the owner[^]*Tarea cerrada automáticamente: el contrato se ha guardado completo\.\s*$/,
            ),
          }),
        });
      });

      it('should close the task with the last status when the workspace has no DONE', async () => {
        const { service, update, taskId } = await setUpSaved({}, [
          'NEW',
          'CLOSED',
        ]);

        await save(service, []);

        expect(update).toHaveBeenCalledWith(
          taskId,
          expect.objectContaining({ status: 'CLOSED' }),
        );
      });

      it.each([
        { title: 'finished', task: { status: 'DONE' } },
        {
          title: 'cancelled',
          task: { status: 'CANCELLED' },
          taskStatuses: ['TODO', 'DONE', 'CANCELLED'],
        },
        { title: 'deleted', task: null },
        { title: 'soft-deleted', task: { deletedAt: new Date() } },
      ])(
        'should not reopen or replace a $title task until the contract changes status',
        async ({ task, taskStatuses }) => {
          const { service, insert, update } = await setUpSaved(
            task,
            taskStatuses,
          );

          await save(service, ['proposal sent']);

          expect(insert).not.toHaveBeenCalled();
          expect(update).not.toHaveBeenCalled();

          await save(service, []);
          await save(service, ['proposal sent']);

          expect(insert).toHaveBeenCalledTimes(1);
        },
      );
    });
  });

  describe('the warning that a contract is about to expire', () => {
    const warnedOn = new Date('2027-01-07T04:00:00.000Z');
    const expiringContract = {
      ...contract,
      viewId: 'team-view',
      status: ViewContractStatus.VALID,
      expiresOn: '2027-01-10',
      taskId: null,
      taskBody: null,
      selectWarnings: [],
    } as unknown as ViewContractRow;
    const { service: warningService } = setUp();
    const warning = warningService.findNewExpiryWarning(
      expiringContract,
      warnedOn,
    ) as string;
    const warnedContract = {
      ...expiringContract,
      taskId: 'task-id',
      taskBody: warning,
      selectWarnings: ['Han cambiado las opciones.', warning],
    };

    const saveAsValid = async (contractToSave: ViewContractRow) => {
      const { service, update, insert } = setUp({
        taskStatuses: ['TODO', 'DONE'],
      });

      await service.syncTask({
        transactionScope: {
          workspaceId,
          executeRawQuery: jest.fn(),
          getRepository: () => ({
            findOneBy: async () => ({ id: 'task-id', status: 'TODO' }),
            insert,
            update,
          }),
        } as never,
        view: buildView('team-view') as never,
        contract: contractToSave,
        missingTriggers: [],
        isTransition: false,
        shouldDropSelectWarnings: true,
        closingReason: 'el contrato se ha guardado completo',
        now: warnedOn,
      });

      return update.mock.calls;
    };

    it('should start three days before and name the date', () => {
      expect(warning).toContain('caduca el 2027-01-10');
      expect(
        warningService.findNewExpiryWarning(
          expiringContract,
          new Date('2027-01-06T23:59:00.000Z'),
        ),
      ).toBeUndefined();
    });

    it.each([
      { title: 'already given', overrides: { taskBody: warning } },
      { title: 'without a date', overrides: { expiresOn: null } },
      {
        title: 'archived',
        overrides: { status: ViewContractStatus.ARCHIVED },
      },
    ])('should not be given when $title', ({ overrides }) => {
      expect(
        warningService.findNewExpiryWarning(
          { ...expiringContract, ...overrides },
          warnedOn,
        ),
      ).toBeUndefined();
    });

    it('should stay in the open task when the contract is saved with the same date', async () => {
      expect(await saveAsValid(warnedContract)).toEqual([
        [
          'task-id',
          {
            title:
              'La vista «Pipeline» dejará de estar compartida: su contrato caduca el 2027-01-10',
            bodyV2: expect.objectContaining({
              markdown: expect.not.stringContaining('opciones'),
            }),
          },
        ],
      ]);
    });

    it('should close the task when the contract is saved with a later date', async () => {
      expect(
        await saveAsValid({ ...warnedContract, expiresOn: '2027-06-30' }),
      ).toEqual([['task-id', expect.objectContaining({ status: 'DONE' })]]);
    });
  });
});
