import { randomUUID } from 'node:crypto';

import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { updateOneOperationFactory } from 'test/integration/graphql/utils/update-one-operation-factory.util';
import { buildBaseManifest } from 'test/integration/metadata/suites/application/utils/build-base-manifest.util';
import { cleanupApplicationAndAppRegistration } from 'test/integration/metadata/suites/application/utils/cleanup-application-and-app-registration.util';
import { setupApplicationForSync } from 'test/integration/metadata/suites/application/utils/setup-application-for-sync.util';
import { syncApplication } from 'test/integration/metadata/suites/application/utils/sync-application.util';
import { updateOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/update-one-field-metadata.util';
import { makeRestApiRequest } from 'test/integration/rest/utils/make-rest-api-request.util';
import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';
import { expectEventually } from 'test/integration/utils/expect-eventually.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType } from 'twenty-shared/types';

import { type ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

const SUFFIX = randomUUID().slice(0, 8);
const PREFIX = `Freshness ${SUFFIX}`;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const UNCOVERED_EVENT = { eventName: 'proposal sent', fieldNames: ['stage'] };
const OPTIONS = ['ONE', 'TWO', 'THREE'].map((value, position) => ({
  id: randomUUID(),
  label: value.toLowerCase(),
  value,
  position,
  color: 'green' as const,
}));

type ContractRow = {
  status: string;
  statusChangedAt: Date;
  lastDataChangeAt: Date | null;
  taskId: string | null;
  updatedAt: Date;
};

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  assigneeId: string | null;
  bodyV2: { markdown: string } | null;
};

const run = async <TResult = { id: string }>(
  toolName: string,
  toolArguments: Record<string, unknown>,
  token?: string,
): Promise<TResult> => {
  const output = await executeToolThroughMcp<TResult>({
    toolName,
    toolArguments,
    token,
  });

  expect(output.error).toBeUndefined();

  // The metadata tools answer with the bare entity
  return output.result ?? (output as TResult);
};

const readContract = async (viewId: string): Promise<ContractRow> => {
  const [contract] = await global.testDataSource.query(
    `SELECT * FROM core."viewContract" WHERE "viewId" = $1`,
    [viewId],
  );

  return contract;
};

const readView = async (viewId: string) => {
  const [view] = await global.testDataSource.query(
    `SELECT "visibility", "deletedAt" FROM core."view" WHERE "id" = $1`,
    [viewId],
  );

  return view;
};

const findTasks = async (
  viewName: string,
  token?: string,
): Promise<TaskRecord[]> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id title status assigneeId bodyV2 { markdown }',
      filter: { title: { like: `%«${viewName}»%` } },
    }),
    token,
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: TaskRecord }) => node,
  );
};

const updateRecord = async (
  objectMetadataSingularName: string,
  recordId: string,
  data: object,
) => {
  const response = await makeGraphqlApiRequest(
    updateOneOperationFactory({
      objectMetadataSingularName,
      gqlFields: 'id',
      recordId,
      data,
    }),
  );

  expect(response.body.errors).toBeUndefined();
};

describe('View contract freshness (integration)', () => {
  let job: ViewContractFreshnessCronJob;
  let ycombinatorToken: string;
  const createdViews: { id: string; token?: string }[] = [];
  const createdAgentIds: string[] = [];
  const createdWorkflowIds: string[] = [];
  const createdFields: { id: string; token?: string }[] = [];

  const createView = async (
    name: string,
    contract: Record<string, unknown> = {},
    viewArguments: Record<string, unknown> = {},
    token?: string,
  ) => {
    const viewName = `${PREFIX} ${name}`;
    const { id } = await run(
      'upsert_complete_view',
      {
        objectNameSingular: 'opportunity',
        name: viewName,
        contract: buildViewContract({
          objectNameSingular:
            (viewArguments.objectNameSingular as string) ?? 'opportunity',
          ...(viewArguments.objectNameSingular === 'task' && {
            fieldSources: [{ fieldName: 'title', source: 'MANUAL' }],
          }),
          ...contract,
        }),
        ...viewArguments,
      },
      token,
    );

    createdViews.push({ id, token });

    return { id, viewName };
  };

  const createAgentFor = async (eventName: string) => {
    const { id } = await run('create_agent', {
      label: `${PREFIX} ${eventName}`,
      prompt: 'Keep the view up to date.',
      triggers: [
        {
          type: 'DATABASE_EVENT',
          instructions: 'Update the view.',
          settings: { eventName },
        },
      ],
    });

    createdAgentIds.push(id);
  };

  const readLastDataChange = async (viewId: string) => {
    await job.handle();

    const { lastDataChangeAt } = await readContract(viewId);

    jestExpectToBeDefined(lastDataChangeAt);

    return lastDataChangeAt.getTime();
  };

  beforeAll(async () => {
    job = getAppProviderByClassName('ViewContractFreshnessCronJob');
    ycombinatorToken = await generateYCombinatorAdminAccessToken();
  });

  afterAll(async () => {
    for (const { id, token } of createdViews) {
      await executeToolThroughMcp({
        toolName: 'delete_view',
        toolArguments: { id },
        token,
      });
    }

    for (const id of createdAgentIds) {
      await run('delete_agent', { id });
    }

    for (const coreWorkflowId of createdWorkflowIds) {
      await executeToolThroughMcp({
        toolName: 'delete_workflow',
        toolArguments: { coreWorkflowId },
      });
    }

    for (const { id, token } of createdFields) {
      await run('update_field_metadata', { id, isActive: false }, token);
      await run('delete_field_metadata', { id }, token);
    }

    for (const token of [undefined, ycombinatorToken]) {
      await makeGraphqlApiRequest(
        destroyManyOperationFactory({
          objectMetadataSingularName: 'task',
          objectMetadataPluralName: 'tasks',
          gqlFields: 'id',
          filter: { title: { like: `%${PREFIX}%` } },
        }),
        token,
      );
    }
  });

  describe('R1.1: data that stops changing', () => {
    it('marks the contract STALE with one task in each workspace, changes nothing on a second run, and goes back to VALID when the data changes', async () => {
      const { id, viewName } = await createView('stale');
      const foreign = await createView('stale', {}, {}, ycombinatorToken);
      const lastDataChange = await readLastDataChange(id);

      expect((await readContract(id)).status).toBe('VALID');
      expect(await findTasks(viewName)).toEqual([]);

      const foreignLastDataChange = (await readContract(foreign.id))
        .lastDataChangeAt;

      jestExpectToBeDefined(foreignLastDataChange);

      const now = new Date(
        Math.max(lastDataChange, foreignLastDataChange.getTime()) +
          8 * DAY_IN_MS +
          60_000,
      );

      await job.handle({ now });

      const staleContract = await readContract(id);
      const staleTasks = await findTasks(viewName);

      expect(staleContract.status).toBe('STALE');
      expect((await readContract(foreign.id)).status).toBe('STALE');
      expect(staleTasks).toEqual([
        {
          id: staleContract.taskId,
          title: `Revisa la vista «${viewName}»: 8 días sin cambios en sus datos`,
          status: 'TODO',
          assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
          bodyV2: { markdown: expect.stringContaining(id) },
        },
      ]);
      expect(await findTasks(viewName, ycombinatorToken)).toHaveLength(1);

      await job.handle({ now });

      expect(await readContract(id)).toEqual(staleContract);
      expect(await findTasks(viewName)).toEqual(staleTasks);

      const schema = getWorkspaceSchemaName(SEED_APPLE_WORKSPACE_ID);
      const [opportunity] = await global.testDataSource.query(
        `SELECT "id" FROM "${schema}"."opportunity" WHERE "deletedAt" IS NULL LIMIT 1`,
      );
      const setUpdatedAt = (date: Date) =>
        global.testDataSource.query(
          `UPDATE "${schema}"."opportunity" SET "updatedAt" = $2 WHERE "id" = $1`,
          [opportunity.id, date],
        );

      // The change happens at the time of the moved clock
      await setUpdatedAt(now);

      try {
        await job.handle({ now });
      } finally {
        await setUpdatedAt(new Date());
      }

      expect(await readContract(id)).toMatchObject({
        status: 'VALID',
        lastDataChangeAt: now,
      });
      expect((await readContract(foreign.id)).status).toBe('STALE');

      const [closedTask, ...otherTasks] = await findTasks(viewName);

      expect(otherTasks).toEqual([]);
      expect(closedTask).toMatchObject({
        id: staleTasks[0].id,
        status: 'DONE',
        bodyV2: {
          markdown: expect.stringMatching(
            /Tarea cerrada automáticamente: los datos de la vista han vuelto a cambiar\.\s*$/,
          ),
        },
      });
    });

    it('does not take its own tasks for data changes of a view of tasks', async () => {
      const { id, viewName } = await createView(
        'of tasks',
        {},
        { objectNameSingular: 'task' },
      );
      const now = new Date(
        (await readLastDataChange(id)) + 8 * DAY_IN_MS + 60_000,
      );

      await job.handle({ now });
      await job.handle({ now });

      expect((await readContract(id)).status).toBe('STALE');
      expect(await findTasks(viewName)).toMatchObject([{ status: 'TODO' }]);
    });
  });

  it('R1.2: an INCOMPLETE contract becomes VALID when its workflow is activated, without saving it', async () => {
    const workflowName = `${PREFIX} workflow`;
    const stepId = randomUUID();
    const { coreWorkflowId, coreWorkflowVersionId } = await run<{
      coreWorkflowId: string;
      coreWorkflowVersionId: string;
    }>('create_complete_workflow', {
      name: workflowName,
      trigger: {
        name: 'Record is deleted',
        type: 'DATABASE_EVENT',
        settings: { eventName: 'opportunity.deleted', outputSchema: {} },
        nextStepIds: [stepId],
        position: { x: 0, y: 0 },
      },
      steps: [
        {
          id: stepId,
          name: 'Create a company',
          type: 'CREATE_RECORD',
          valid: true,
          settings: {
            input: { objectName: 'company', objectRecord: { name: PREFIX } },
            outputSchema: {},
            errorHandlingOptions: {
              retryOnFailure: { value: 0 },
              continueOnFailure: { value: false },
            },
          },
          nextStepIds: [],
        },
      ],
      stepPositions: [],
      edges: [],
    });

    createdWorkflowIds.push(coreWorkflowId);

    const { id, viewName } = await createView('waits for a workflow', {
      events: [
        {
          eventName: 'opportunity.deleted',
          fieldNames: ['stage'],
          responsible: { type: 'WORKFLOW', reference: workflowName },
        },
      ],
    });

    await job.handle();
    expect((await readContract(id)).status).toBe('INCOMPLETE');

    const activation = await executeToolThroughMcp({
      toolName: 'activate_workflow_version',
      toolArguments: { coreWorkflowVersionId },
    });

    expect(activation.error).toBeUndefined();

    await job.handle();
    expect((await readContract(id)).status).toBe('VALID');
    expect(await findTasks(viewName)).toMatchObject([{ status: 'DONE' }]);

    const deactivation = await executeToolThroughMcp({
      toolName: 'deactivate_workflow_version',
      toolArguments: { coreWorkflowVersionId },
    });

    expect(deactivation.error).toBeUndefined();

    await job.handle();
    expect((await readContract(id)).status).toBe('INCOMPLETE');
    expect(
      (await findTasks(viewName)).map(({ status }) => status).sort(),
    ).toEqual(['DONE', 'TODO']);
  });

  it('R2.1: the same task follows the uncovered events, even if its owner rewrote it, and closes when there are none', async () => {
    const deletedEvent = {
      eventName: 'opportunity.restored',
      fieldNames: ['stage'],
    };
    const { id, viewName } = await createView('two events', {
      events: [UNCOVERED_EVENT, deletedEvent],
    });
    const [task, ...otherTasks] = await findTasks(viewName);

    expect(otherTasks).toEqual([]);
    expect(task.title).toContain('proposal sent, opportunity.restored');
    await updateRecord('task', task.id, {
      bodyV2: { markdown: 'Rewritten by its owner' },
    });

    const save = () =>
      run<{ status: string }>('set_view_contract', {
        viewId: id,
        contract: buildViewContract({ events: [deletedEvent] }),
      });

    expect((await save()).status).toBe('INCOMPLETE');
    expect(await findTasks(viewName)).toEqual([
      {
        ...task,
        title: `Completa el contrato de la vista «${viewName}»: sin disparador activo para opportunity.restored`,
        bodyV2: { markdown: expect.not.stringContaining('proposal sent') },
      },
    ]);

    await createAgentFor('opportunity.restored');
    expect((await save()).status).toBe('VALID');
    expect(await findTasks(viewName)).toMatchObject([
      { id: task.id, status: 'DONE' },
    ]);
  });

  it('R2: a task its owner finished is not replaced until the contract changes status', async () => {
    const { id, viewName } = await createView('finished task', {
      events: [UNCOVERED_EVENT],
    });
    const [task] = await findTasks(viewName);

    await updateRecord('task', task.id, { status: 'DONE' });
    await job.handle();
    await run('set_view_contract', {
      viewId: id,
      contract: buildViewContract({ events: [UNCOVERED_EVENT] }),
    });

    expect(await findTasks(viewName)).toMatchObject([
      { id: task.id, status: 'DONE' },
    ]);
  });

  describe('R3.1: the options of a select change', () => {
    const createSelectField = async (name: string, token?: string) => {
      const [{ id: objectMetadataId }] = await global.testDataSource.query(
        `SELECT "id" FROM core."objectMetadata"
         WHERE "nameSingular" = 'opportunity' AND "workspaceId" = $1`,
        [
          token === undefined
            ? SEED_APPLE_WORKSPACE_ID
            : SEED_YCOMBINATOR_WORKSPACE_ID,
        ],
      );
      const { id } = await run(
        'create_field_metadata',
        {
          objectMetadataId,
          type: FieldMetadataType.SELECT,
          name,
          label: name,
          options: OPTIONS,
        },
        token,
      );

      createdFields.push({ id, token });

      return id;
    };

    const kanbanBy = (fieldName: string) => ({
      type: 'KANBAN',
      mainGroupByFieldName: fieldName,
    });

    const options = OPTIONS.slice(1);

    it.each([
      {
        path: 'GraphQL',
        update: (idToUpdate: string) =>
          updateOneFieldMetadata({
            expectToFail: false,
            input: { idToUpdate, updatePayload: { options } },
          }).then(({ errors }) => expect(errors).toBeUndefined()),
      },
      {
        path: 'Rest',
        update: (id: string) =>
          makeRestApiRequest({
            method: 'patch',
            path: `/metadata/fields/${id}`,
            body: { options },
          }).then(({ status }) => expect(status).toBe(200)),
      },
      {
        path: 'Tool',
        update: (id: string) => run('update_field_metadata', { id, options }),
      },
    ])(
      'warns through $path the owners of the views that use the field, only in its workspace',
      async ({ path, update }) => {
        const fieldName = `phase${path}${SUFFIX}`;
        const fieldId = await createSelectField(fieldName);
        const kanban = await createView(
          `kanban ${path}`,
          {},
          kanbanBy(fieldName),
        );
        // Removing the option deletes this filter
        const filtered = await createView(
          `filtered ${path}`,
          {},
          { filters: [{ fieldName, operand: 'IS', value: ['ONE'] }] },
        );
        const declared = await createView(`declared ${path}`, {
          fieldSources: [{ fieldName, source: 'MANUAL' }],
        });
        const unrelated = await createView(`unrelated ${path}`);

        await createSelectField(fieldName, ycombinatorToken);

        const foreign = await createView(
          `kanban ${path}`,
          {},
          kanbanBy(fieldName),
          ycombinatorToken,
        );

        await update(fieldId);

        for (const { id, viewName } of [kanban, filtered, declared]) {
          expect(await findTasks(viewName)).toEqual([
            {
              id: (await readContract(id)).taskId,
              title: expect.any(String),
              status: 'TODO',
              assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
              bodyV2: {
                markdown: expect.stringContaining(
                  `Han cambiado las opciones del campo ${fieldName}. Eliminadas: «one» (ONE).`,
                ),
              },
            },
          ]);
          expect((await readContract(id)).status).toBe('VALID');
        }

        expect(await findTasks(unrelated.viewName)).toEqual([]);
        expect(await findTasks(foreign.viewName, ycombinatorToken)).toEqual([]);
        expect((await readContract(foreign.id)).taskId).toBeNull();

        // The warning is not lost when the contract is checked again
        await job.handle();
        expect(await findTasks(kanban.viewName)).toMatchObject([
          {
            status: 'TODO',
            bodyV2: { markdown: expect.stringContaining('«one» (ONE)') },
          },
        ]);
      },
      60000,
    );

    it('warns when an app sync changes the options of its field', async () => {
      const appId = randomUUID();
      const roleId = randomUUID();
      const fieldUniversalIdentifier = randomUUID();
      const fieldName = `appPhase${SUFFIX}`;
      const sync = async (fieldOptions: typeof OPTIONS) => {
        const { errors } = await syncApplication({
          expectToFail: false,
          manifest: buildBaseManifest({
            appId,
            roleId,
            overrides: {
              fields: [
                {
                  universalIdentifier: fieldUniversalIdentifier,
                  objectUniversalIdentifier:
                    STANDARD_OBJECTS.opportunity.universalIdentifier,
                  type: FieldMetadataType.SELECT,
                  name: fieldName,
                  label: fieldName,
                  options: fieldOptions,
                },
              ],
            },
          }),
        });

        expect(errors).toBeUndefined();
      };

      await setupApplicationForSync({
        applicationUniversalIdentifier: appId,
        name: PREFIX,
        description: PREFIX,
        sourcePath: `freshness-${SUFFIX}`,
      });

      try {
        await sync(OPTIONS);
        jest.useRealTimers();

        const { viewName } = await createView(
          'kanban of an app field',
          {},
          kanbanBy(fieldName),
        );

        await sync(options);
        await expectEventually(async () =>
          expect(await findTasks(viewName)).toMatchObject([
            {
              bodyV2: {
                markdown: expect.stringContaining(
                  `campo ${fieldName}. Eliminadas: «one» (ONE).`,
                ),
              },
            },
          ]),
        );
      } finally {
        jest.useRealTimers();
        await cleanupApplicationAndAppRegistration({
          applicationUniversalIdentifier: appId,
        });
      }
    }, 60000);
  });

  describe('R4.1: archiving', () => {
    const daysAfterIncomplete = async (viewId: string, days: number) =>
      new Date(
        (await readContract(viewId)).statusChangedAt.getTime() +
          days * DAY_IN_MS,
      );

    it('says the date three days before, archives in both workspaces, and restores with a contract', async () => {
      const contract = { events: [UNCOVERED_EVENT] };
      const { id, viewName } = await createView('abandoned', contract);
      const foreign = await createView(
        'abandoned',
        contract,
        {},
        ycombinatorToken,
      );
      const archiveDate = (await daysAfterIncomplete(id, 15))
        .toISOString()
        .slice(0, 10);
      const [task] = await findTasks(viewName);

      await job.handle({ now: await daysAfterIncomplete(id, 11) });
      expect(await findTasks(viewName)).toEqual([task]);

      await job.handle({ now: await daysAfterIncomplete(id, 12) });
      expect(await findTasks(viewName)).toEqual([
        {
          ...task,
          bodyV2: {
            markdown: expect.stringContaining(
              `la vista se archivará el ${archiveDate}`,
            ),
          },
        },
      ]);

      await job.handle({ now: await daysAfterIncomplete(id, 14) });
      expect((await readContract(id)).status).toBe('INCOMPLETE');

      await job.handle({ now: await daysAfterIncomplete(foreign.id, 15) });

      for (const view of [
        { id, token: undefined },
        { id: foreign.id, token: ycombinatorToken },
      ]) {
        expect((await readContract(view.id)).status).toBe('ARCHIVED');
        expect(await readView(view.id)).toEqual({
          visibility: 'UNLISTED',
          deletedAt: null,
        });
        expect(await findTasks(viewName, view.token)).toMatchObject([
          {
            status: 'TODO',
            title: expect.stringContaining('se ha archivado'),
            bodyV2: {
              markdown: expect.stringContaining('vuelve a publicarla'),
            },
          },
        ]);
      }

      // Tim owns both contracts, so Tim can publish the view again
      const publish = (contract?: object) =>
        executeToolThroughMcp({
          toolName: 'update_view',
          toolArguments: {
            id: foreign.id,
            visibility: 'WORKSPACE',
            contract,
          },
          token: ycombinatorToken,
        });

      expect((await publish()).error).toContain('VIEW_CONTRACT_REQUIRED');
      expect((await publish(buildViewContract())).error).toBeUndefined();
      expect((await readContract(foreign.id)).status).toBe('VALID');
      expect((await readView(foreign.id)).visibility).toBe('WORKSPACE');
      expect(await findTasks(viewName, ycombinatorToken)).toMatchObject([
        { status: 'DONE' },
      ]);
    });

    it('archives nothing for being INCOMPLETE when the variable is 0, but still archives what expired', async () => {
      const incomplete = await createView('kept', {
        events: [UNCOVERED_EVENT],
      });
      const expired = await createView('expired', { expiresOn: '2027-06-30' });

      await createConfigVariable({
        input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS', value: 0 },
      });

      try {
        await job.handle({ now: new Date('2027-06-30T23:00:00.000Z') });
        expect((await readContract(expired.id)).status).not.toBe('ARCHIVED');

        await job.handle({ now: new Date('2027-07-01T04:00:00.000Z') });
      } finally {
        await deleteConfigVariable({
          input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS' },
        });
      }

      expect((await readContract(incomplete.id)).status).toBe('INCOMPLETE');
      expect((await readView(incomplete.id)).visibility).toBe('WORKSPACE');
      expect((await readContract(expired.id)).status).toBe('ARCHIVED');
      expect((await readView(expired.id)).visibility).toBe('UNLISTED');
      expect(await findTasks(expired.viewName)).toMatchObject([
        {
          bodyV2: {
            markdown: expect.stringContaining('caducó el 2027-06-30'),
          },
        },
      ]);
    });
  });
});
