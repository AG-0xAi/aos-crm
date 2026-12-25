import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import {
  coreWorkflowGraphqlRequest,
  createCoreWorkflow,
  deleteCoreWorkflows,
} from 'test/integration/graphql/suites/workflow/utils/core-workflow.util';
import { createOneOperationFactory } from 'test/integration/graphql/utils/create-one-operation-factory.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { updateOneOperationFactory } from 'test/integration/graphql/utils/update-one-operation-factory.util';
import { buildBaseManifest } from 'test/integration/metadata/suites/application/utils/build-base-manifest.util';
import { cleanupApplicationAndAppRegistration } from 'test/integration/metadata/suites/application/utils/cleanup-application-and-app-registration.util';
import { setupApplicationForSync } from 'test/integration/metadata/suites/application/utils/setup-application-for-sync.util';
import { syncApplication } from 'test/integration/metadata/suites/application/utils/sync-application.util';
import { updateOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/update-one-field-metadata.util';
import { findManyObjectMetadataQueryFactory } from 'test/integration/metadata/suites/object-metadata/utils/find-many-object-metadata-query-factory.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { makeRestApiRequest } from 'test/integration/rest/utils/make-rest-api-request.util';
import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';
import { expectEventually } from 'test/integration/utils/expect-eventually.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { WorkflowVisibility, FieldMetadataType } from 'twenty-shared/types';

import { type ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';
import { type ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

const SUFFIX = randomUUID().slice(0, 8);
const PREFIX = `Freshness ${SUFFIX}`;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const OPEN_STATUS = expect.not.stringMatching(/^DONE$/);
const UNCOVERED_EVENT = { eventName: 'proposal sent', fieldNames: ['stage'] };
const OPTIONS = ['ONE', 'TWO', 'THREE'].map((value, position) => ({
  id: randomUUID(),
  label: value.toLowerCase(),
  value,
  position,
  color: 'green' as const,
}));

type ContractOutput = {
  status: string;
  lastDataChangeAt: string | null;
  lastReviewedAt: string;
};

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  assigneeId: string | null;
  bodyV2: { markdown: string } | null;
  updatedAt: string;
};

const run = async <TResult = { id: string }>(
  toolName: string,
  toolArguments: Record<string, unknown>,
  // Archiving leaves a view visible to its owner only, so the owner calls
  token = APPLE_JANE_ADMIN_ACCESS_TOKEN,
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

const readContract = async (
  viewId: string,
  token?: string,
): Promise<ContractOutput> => {
  const { contract } = await run<{ contract: ContractOutput | null }>(
    'get_view_contract',
    { viewId },
    token,
  );

  jestExpectToBeDefined(contract);

  return contract;
};

const readVisibility = async (viewId: string, token?: string) =>
  (await run<{ visibility: string }>('get_view', { id: viewId }, token))
    .visibility;

const listTeamViewIds = async (token?: string) =>
  (
    await run<{ views: { viewId: string }[] }>('list_view_contracts', {}, token)
  ).views.map(({ viewId }) => viewId);

const findTasks = async (
  viewName: string,
  token?: string,
): Promise<TaskRecord[]> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id title status assigneeId updatedAt bodyV2 { markdown }',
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
): Promise<{ updatedAt: string }> => {
  const response = await makeGraphqlApiRequest(
    updateOneOperationFactory({
      objectMetadataSingularName,
      gqlFields: 'id updatedAt',
      recordId,
      data,
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return Object.values<{ updatedAt: string }>(response.body.data)[0];
};

const listInRegistry = async (
  token: string,
  viewIds: string[],
): Promise<{ view: { id: string } }[]> => {
  const response = await makeMetadataApiRequest(
    {
      query: gql`
        query ViewContracts {
          viewContracts {
            view {
              id
            }
          }
        }
      `,
    },
    token,
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.viewContracts.filter(
    ({ view }: { view: { id: string } }) => viewIds.includes(view.id),
  );
};

const listArchivedInRegistry = async (
  token: string,
  viewIds: string[],
): Promise<
  {
    view: { id: string };
    contract: { status: string; statusChangedAt: string };
    archiveReason: string;
  }[]
> => {
  const response = await makeMetadataApiRequest(
    {
      query: gql`
        query ArchivedViewContracts {
          viewContracts(status: ARCHIVED) {
            view {
              id
            }
            contract {
              status
              statusChangedAt
            }
            archiveReason
          }
        }
      `,
    },
    token,
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.viewContracts.filter(
    ({ view }: { view: { id: string } }) => viewIds.includes(view.id),
  );
};

const restoreThroughGraphql = async (viewId: string, token: string) => {
  const response = await makeMetadataApiRequest(
    {
      query: gql`
        mutation RestoreView($viewId: UUID!, $contract: ViewContractInput!) {
          setViewContract(
            viewId: $viewId
            contract: $contract
            shouldPublish: true
          ) {
            contract {
              status
            }
          }
        }
      `,
      variables: {
        viewId,
        contract: buildViewContract({
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JONY,
        }),
      },
    },
    token,
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.setViewContract.contract.status;
};

const findOpportunityObjectId = async (token?: string): Promise<string> => {
  const response = await makeMetadataApiRequest(
    findManyObjectMetadataQueryFactory({
      input: { filter: {}, paging: { first: 1000 } },
      gqlFields: 'id nameSingular',
    }),
    token,
  );

  expect(response.body.errors).toBeUndefined();

  const opportunity = response.body.data.objects.edges.find(
    ({ node }: { node: { nameSingular: string } }) =>
      node.nameSingular === 'opportunity',
  );

  jestExpectToBeDefined(opportunity);

  return opportunity.node.id;
};

describe('View contract freshness (integration)', () => {
  let job: ViewContractFreshnessCronJob;
  let ycombinatorToken: string;
  const opportunityId = randomUUID();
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
          ownerWorkspaceMemberId:
            token === undefined
              ? WORKSPACE_MEMBER_DATA_SEED_IDS.JANE
              : WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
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

    return new Date(lastDataChangeAt).getTime();
  };

  beforeAll(async () => {
    job = getAppProviderByClassName('ViewContractFreshnessCronJob');
    ycombinatorToken = await generateYCombinatorAdminAccessToken();

    const { body } = await makeGraphqlApiRequest(
      createOneOperationFactory({
        objectMetadataSingularName: 'opportunity',
        gqlFields: 'id',
        data: { id: opportunityId, name: PREFIX },
      }),
    );

    expect(body.errors).toBeUndefined();
  });

  afterAll(async () => {
    for (const { id, token } of createdViews) {
      const { error } = await executeToolThroughMcp({
        toolName: 'delete_view',
        toolArguments: { id },
        token: token ?? APPLE_JANE_ADMIN_ACCESS_TOKEN,
      });

      // The kanban of the app field went away with the field
      expect(error ?? 'not found').toContain('not found');
    }

    for (const id of createdAgentIds) {
      await run('delete_agent', { id });
    }

    for (const coreWorkflowId of createdWorkflowIds) {
      await run('delete_workflow', { coreWorkflowId });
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

    await makeGraphqlApiRequest(
      destroyManyOperationFactory({
        objectMetadataSingularName: 'opportunity',
        objectMetadataPluralName: 'opportunities',
        gqlFields: 'id',
        filter: { id: { eq: opportunityId } },
      }),
    );
  }, 120000);

  it('leaves alone a team view someone made personal: no task names it, whatever it is called now', async () => {
    const { id, viewName } = await createView('made personal');
    const lastDataChange = await readLastDataChange(id);
    const personalName = `${PREFIX} renamed while personal`;

    await run('update_view', {
      id,
      visibility: 'UNLISTED',
      name: personalName,
    });

    await job.handle({
      now: new Date(lastDataChange + 8 * DAY_IN_MS + 60_000),
    });

    expect(await findTasks(personalName)).toEqual([]);
    expect(await findTasks(viewName)).toEqual([]);
  });

  describe('R1.1: data that stops changing', () => {
    it('marks the contract STALE with one task in each workspace, changes nothing on a second run, and goes back to VALID when the data changes', async () => {
      const { id, viewName } = await createView('stale');
      const foreign = await createView('stale', {}, {}, ycombinatorToken);
      const lastDataChange = await readLastDataChange(id);

      expect((await readContract(id)).status).toBe('VALID');
      expect(await findTasks(viewName)).toEqual([]);

      const now = new Date(lastDataChange + 8 * DAY_IN_MS + 60_000);

      await job.handle({ now });

      const staleContract = await readContract(id);
      const staleTasks = await findTasks(viewName);

      expect(staleContract.status).toBe('STALE');
      expect((await readContract(foreign.id, ycombinatorToken)).status).toBe(
        'STALE',
      );
      expect(staleTasks).toEqual([
        {
          id: expect.any(String),
          title: `Revisa la vista «${viewName}»: 8 días sin cambios en sus datos`,
          status: OPEN_STATUS,
          assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
          updatedAt: expect.any(String),
          bodyV2: { markdown: expect.stringContaining(id) },
        },
      ]);
      expect(await findTasks(viewName, ycombinatorToken)).toHaveLength(1);

      await job.handle({ now });

      expect(await readContract(id)).toEqual(staleContract);
      expect(await findTasks(viewName)).toEqual(staleTasks);

      const { updatedAt } = await updateRecord('opportunity', opportunityId, {
        name: `${PREFIX} changed`,
      });

      // More than 7 days after the previous change, but not after this one
      await job.handle({
        now: new Date(new Date(updatedAt).getTime() + 7 * DAY_IN_MS),
      });

      expect(await readContract(id)).toMatchObject({
        status: 'VALID',
        lastDataChangeAt: updatedAt,
      });
      expect((await readContract(foreign.id, ycombinatorToken)).status).toBe(
        'STALE',
      );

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
      expect(await findTasks(viewName)).toMatchObject([
        { status: OPEN_STATUS },
      ]);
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

    const [{ id: taskId }] = await findTasks(viewName);

    await run('activate_workflow_version', { coreWorkflowVersionId });

    await job.handle();
    expect((await readContract(id)).status).toBe('VALID');
    expect(await findTasks(viewName)).toMatchObject([
      { id: taskId, status: 'DONE' },
    ]);

    await run('deactivate_workflow_version', { coreWorkflowVersionId });

    await job.handle();
    expect((await readContract(id)).status).toBe('INCOMPLETE');

    const tasks = await findTasks(viewName);

    expect(tasks).toHaveLength(2);
    expect(tasks).toMatchObject(
      tasks.map(({ id }) => ({
        status: id === taskId ? 'DONE' : OPEN_STATUS,
      })),
    );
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
        contract: buildViewContract({
          events: [deletedEvent],
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
        }),
      });

    expect((await save()).status).toBe('INCOMPLETE');
    expect(await findTasks(viewName)).toEqual([
      {
        ...task,
        title: `Completa el contrato de la vista «${viewName}»: sin disparador activo para opportunity.restored`,
        updatedAt: expect.any(String),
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
      contract: buildViewContract({
        events: [UNCOVERED_EVENT],
        ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
      }),
    });

    expect(await findTasks(viewName)).toMatchObject([
      { id: task.id, status: 'DONE' },
    ]);
  });

  describe('a contract responsible that no longer exists', () => {
    const coreWorkflowIds: string[] = [];

    afterAll(async () => {
      if (coreWorkflowIds.length > 0) {
        await deleteCoreWorkflows({ coreWorkflowIds });
      }
    });

    const createWorkflow = async (name: string) => {
      const { coreWorkflowId } = await createCoreWorkflow({ name });

      coreWorkflowIds.push(coreWorkflowId);

      return coreWorkflowId;
    };

    const deleteWorkflow = async (coreWorkflowId: string) => {
      await deleteCoreWorkflows({ coreWorkflowIds: [coreWorkflowId] });
      coreWorkflowIds.splice(coreWorkflowIds.indexOf(coreWorkflowId), 1);
    };

    const createViewKeptBy = async (name: string, reference: string) => {
      const view = await createView(name, {
        responsible: { type: 'WORKFLOW', reference },
        expectedFreshnessDays: 3650,
      });

      await job.handle();
      expect((await readContract(view.id)).status).toBe('VALID');
      expect(await findTasks(view.viewName)).toEqual([]);

      return view;
    };

    // Everybody reads tasks, and the workflow can have been private
    const openTaskWithoutTheName = (viewName: string, reference: string) => ({
      id: expect.any(String),
      title: `Completa el contrato de la vista «${viewName}»: el flujo de trabajo responsable ya no existe`,
      status: OPEN_STATUS,
      assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
      updatedAt: expect.any(String),
      bodyV2: {
        markdown: expect.not.stringContaining(reference),
      },
    });

    it('marks the contract INCOMPLETE when its workflow, named by name, is deleted, and does not rewrite the task the next day', async () => {
      const workflowName = `${PREFIX} deleted by name`;
      const coreWorkflowId = await createWorkflow(workflowName);
      const { id, viewName } = await createViewKeptBy(
        'kept by a deleted name',
        workflowName,
      );

      await deleteWorkflow(coreWorkflowId);
      await job.handle();

      expect((await readContract(id)).status).toBe('INCOMPLETE');

      const tasks = await findTasks(viewName);

      expect(tasks).toEqual([openTaskWithoutTheName(viewName, workflowName)]);

      await job.handle({ now: new Date(Date.now() + DAY_IN_MS) });

      expect(await findTasks(viewName)).toEqual(tasks);
    });

    it('marks the contract INCOMPLETE when its workflow is renamed, and closes the task once the name exists again', async () => {
      const workflowName = `${PREFIX} renamed`;
      const coreWorkflowId = await createWorkflow(workflowName);
      const { id, viewName } = await createViewKeptBy(
        'kept by a renamed workflow',
        workflowName,
      );

      await coreWorkflowGraphqlRequest({
        query: `
          mutation UpdateCoreWorkflow($input: UpdateCoreWorkflowInput!) {
            updateCoreWorkflow(input: $input) {
              id
            }
          }
        `,
        variables: {
          input: { coreWorkflowId, name: `${workflowName} again` },
        },
      });
      await job.handle();

      expect((await readContract(id)).status).toBe('INCOMPLETE');

      const tasks = await findTasks(viewName);

      expect(tasks).toEqual([openTaskWithoutTheName(viewName, workflowName)]);

      await createWorkflow(workflowName);
      await job.handle();

      expect((await readContract(id)).status).toBe('VALID');
      expect(await findTasks(viewName)).toMatchObject([
        {
          id: tasks[0].id,
          status: 'DONE',
          bodyV2: {
            markdown: expect.stringMatching(
              /Tarea cerrada automáticamente: el responsable del contrato existe y todos sus eventos tienen un disparador activo\.\s*$/,
            ),
          },
        },
      ]);
    });

    it('marks the contract INCOMPLETE when its workflow, named by id, is deleted', async () => {
      const coreWorkflowId = await createWorkflow(`${PREFIX} deleted by id`);
      const { id, viewName } = await createViewKeptBy(
        'kept by a deleted id',
        coreWorkflowId,
      );

      await deleteWorkflow(coreWorkflowId);
      await job.handle();

      expect((await readContract(id)).status).toBe('INCOMPLETE');
      expect(await findTasks(viewName)).toEqual([
        openTaskWithoutTheName(viewName, coreWorkflowId),
      ]);
    });

    it('leaves VALID, with no task, a contract whose workflow a member made private', async () => {
      const workflowName = `${PREFIX} made private`;
      const coreWorkflowId = await createWorkflow(workflowName);
      const views = [
        await createViewKeptBy('kept by a private name', workflowName),
        await createViewKeptBy('kept by a private id', coreWorkflowId),
      ];

      await coreWorkflowGraphqlRequest({
        query: `
          mutation UpdateCoreWorkflowVisibility(
            $input: UpdateCoreWorkflowVisibilityInput!
          ) {
            updateCoreWorkflowVisibility(input: $input) {
              id
            }
          }
        `,
        variables: {
          input: { coreWorkflowId, visibility: WorkflowVisibility.PRIVATE },
        },
      });
      await job.handle();

      for (const { id, viewName } of views) {
        expect((await readContract(id)).status).toBe('VALID');
        expect(await findTasks(viewName)).toEqual([]);
      }
    });
  });

  describe('R3.1: the options of a select change', () => {
    const createSelectField = async (name: string, token?: string) => {
      const { id } = await run(
        'create_field_metadata',
        {
          objectMetadataId: await findOpportunityObjectId(token),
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
              id: expect.any(String),
              title: expect.any(String),
              status: OPEN_STATUS,
              assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
              updatedAt: expect.any(String),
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
        expect((await readContract(foreign.id, ycombinatorToken)).status).toBe(
          'VALID',
        );

        // The warning is not lost when the contract is checked again
        await job.handle();
        expect(await findTasks(kanban.viewName)).toMatchObject([
          {
            status: OPEN_STATUS,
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
    // These contracts are saved once, so they became INCOMPLETE in that save
    const daysAfterIncomplete = async (
      viewId: string,
      days: number,
      token?: string,
    ) =>
      new Date(
        new Date((await readContract(viewId, token)).lastReviewedAt).getTime() +
          days * DAY_IN_MS,
      );

    const publish = (
      id: string,
      contract?: object,
      token = APPLE_JANE_ADMIN_ACCESS_TOKEN,
    ) =>
      executeToolThroughMcp({
        toolName: 'update_view',
        toolArguments: { id, visibility: 'WORKSPACE', contract },
        token,
      });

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
          updatedAt: expect.any(String),
          bodyV2: {
            markdown: expect.stringContaining(
              `la vista se archivará el ${archiveDate}`,
            ),
          },
        },
      ]);

      await job.handle({ now: await daysAfterIncomplete(id, 14) });
      expect((await readContract(id)).status).toBe('INCOMPLETE');

      expect(await listTeamViewIds()).toContain(id);

      await job.handle({
        now: await daysAfterIncomplete(foreign.id, 15, ycombinatorToken),
      });

      for (const view of [
        { id, token: undefined },
        { id: foreign.id, token: ycombinatorToken },
      ]) {
        expect((await readContract(view.id, view.token)).status).toBe(
          'ARCHIVED',
        );
        expect(await readVisibility(view.id, view.token)).toBe('UNLISTED');
        expect(await listTeamViewIds(view.token)).not.toContain(view.id);
        expect(await findTasks(viewName, view.token)).toMatchObject([
          {
            id: view.id === id ? task.id : expect.any(String),
            status: OPEN_STATUS,
            title: expect.stringContaining('se ha archivado'),
            bodyV2: {
              markdown: expect.stringContaining('vuelve a publicarla'),
            },
          },
        ]);
      }

      expect(
        (await publish(foreign.id, undefined, ycombinatorToken)).error,
      ).toContain('VIEW_CONTRACT_REQUIRED');
      expect(
        (await publish(foreign.id, buildViewContract(), ycombinatorToken))
          .error,
      ).toBeUndefined();
      expect((await readContract(foreign.id, ycombinatorToken)).status).toBe(
        'VALID',
      );
      expect(await listTeamViewIds(ycombinatorToken)).toContain(foreign.id);
      expect(await findTasks(viewName, ycombinatorToken)).toMatchObject([
        { status: 'DONE' },
      ]);
    });

    it('gives the owner of a valid contract one task three days before it expires, even with archiving off, and then withdraws the view', async () => {
      const dayFromToday = (days: number) =>
        new Date(Date.now() + days * DAY_IN_MS).toISOString().slice(0, 10);
      const runOnDay = (days: number) =>
        job.handle({ now: new Date(`${dayFromToday(days)}T04:00:00.000Z`) });
      const expiresOn = dayFromToday(200);
      const { id, viewName } = await createView('about to expire', {
        expiresOn,
        expectedFreshnessDays: 3650,
      });

      await createConfigVariable({
        input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS', value: 0 },
      });

      try {
        await runOnDay(196);
        expect(await findTasks(viewName)).toEqual([]);

        await runOnDay(197);

        const tasks = await findTasks(viewName);

        expect(tasks).toEqual([
          {
            id: expect.any(String),
            title: `La vista «${viewName}» dejará de estar compartida: su contrato caduca el ${expiresOn}`,
            status: OPEN_STATUS,
            assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
            updatedAt: expect.any(String),
            bodyV2: {
              markdown: expect.stringContaining(`caduca el ${expiresOn}`),
            },
          },
        ]);

        await runOnDay(200);
        expect(await findTasks(viewName)).toEqual(tasks);
        expect((await readContract(id)).status).toBe('VALID');
        expect(await readVisibility(id)).toBe('WORKSPACE');

        await runOnDay(201);
        expect((await readContract(id)).status).toBe('ARCHIVED');
        expect(await readVisibility(id)).toBe('UNLISTED');
        expect(await findTasks(viewName)).toMatchObject([
          {
            id: tasks[0].id,
            status: OPEN_STATUS,
            title: expect.stringContaining('se ha archivado'),
            bodyV2: {
              markdown: expect.stringContaining(`caducó el ${expiresOn}`),
            },
          },
        ]);
      } finally {
        await deleteConfigVariable({
          input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS' },
        });
      }
    });

    // The dates are close to today because a save always uses the real clock
    it.each([
      { title: 'still open', isTaskFinished: false },
      { title: 'finished by its owner', isTaskFinished: true },
    ])(
      'warns again when the date moves later and back with its task $title, before it withdraws the view',
      async ({ title, isTaskFinished }) => {
        const today = new Date().toISOString().slice(0, 10);
        const dayFromToday = (days: number) =>
          new Date(new Date(today).getTime() + days * DAY_IN_MS)
            .toISOString()
            .slice(0, 10);
        const runOnDay = (days: number) =>
          job.handle({ now: new Date(`${dayFromToday(days)}T04:00:00.000Z`) });
        const expiresOn = dayFromToday(2);
        const contract = {
          expectedFreshnessDays: 3650,
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
        };
        const { id, viewName } = await createView(`moved back, ${title}`, {
          ...contract,
          expiresOn,
        });
        const saveWithDate = (date: string) =>
          run('set_view_contract', {
            viewId: id,
            contract: buildViewContract({ ...contract, expiresOn: date }),
          });
        const findOpenTasks = async () =>
          (await findTasks(viewName)).filter(({ status }) => status !== 'DONE');

        await runOnDay(0);

        const [firstTask, ...otherTasks] = await findOpenTasks();

        expect(otherTasks).toEqual([]);
        expect(firstTask.bodyV2?.markdown).toContain(`caduca el ${expiresOn}`);

        if (isTaskFinished) {
          await updateRecord('task', firstTask.id, { status: 'DONE' });
        }

        await saveWithDate(dayFromToday(60));
        expect(await findOpenTasks()).toEqual([]);

        await saveWithDate(expiresOn);
        await runOnDay(1);
        await runOnDay(2);

        const openTasks = await findOpenTasks();

        expect(await readVisibility(id)).toBe('WORKSPACE');
        expect(openTasks).toEqual([
          expect.objectContaining({
            assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
            bodyV2: {
              markdown: expect.stringContaining(`caduca el ${expiresOn}`),
            },
          }),
        ]);

        await runOnDay(3);
        expect(await readVisibility(id)).toBe('UNLISTED');
        expect(await findOpenTasks()).toMatchObject([{ id: openTasks[0].id }]);
      },
      60000,
    );

    it('keeps an expired view shared when its task cannot be written, and withdraws it on the next run', async () => {
      const expiresOn = new Date(Date.now() + 220 * DAY_IN_MS)
        .toISOString()
        .slice(0, 10);
      const now = new Date(
        new Date(`${expiresOn}T04:00:00.000Z`).getTime() + DAY_IN_MS,
      );
      const { id, viewName } = await createView('task that fails once', {
        expiresOn,
      });
      const viewContractService =
        getAppProviderByClassName<ViewContractService>('ViewContractService');
      const syncTask = viewContractService.syncTask.bind(viewContractService);
      let failureCount = 0;
      const syncTaskSpy = jest
        .spyOn(viewContractService, 'syncTask')
        .mockImplementation(async (args) => {
          if (args.view.id === id && failureCount === 0) {
            failureCount += 1;
            throw new Error('The task could not be written');
          }

          return syncTask(args);
        });

      try {
        await job.handle({ now });

        expect(failureCount).toBe(1);
        expect(await readVisibility(id)).toBe('WORKSPACE');
        expect((await readContract(id)).status).toBe('VALID');
        expect(await findTasks(viewName)).toEqual([]);

        await job.handle({ now });
      } finally {
        syncTaskSpy.mockRestore();
      }

      expect(await readVisibility(id)).toBe('UNLISTED');
      expect((await readContract(id)).status).toBe('ARCHIVED');
      expect(await findTasks(viewName)).toMatchObject([
        {
          status: OPEN_STATUS,
          bodyV2: {
            markdown: expect.stringContaining(`caducó el ${expiresOn}`),
          },
        },
      ]);
    });

    it('archives nothing for being INCOMPLETE when the variable is 0, but still archives what expired, which needs another date to come back', async () => {
      const incomplete = await createView('kept', {
        events: [UNCOVERED_EVENT],
      });
      const daysFromToday = (days: number) =>
        new Date(Date.now() + days * DAY_IN_MS).toISOString().slice(0, 10);
      const expiresOn = daysFromToday(180);
      const expired = await createView('expired', { expiresOn });

      await createConfigVariable({
        input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS', value: 0 },
      });

      try {
        await job.handle({ now: new Date(`${expiresOn}T23:00:00.000Z`) });
        expect((await readContract(expired.id)).status).not.toBe('ARCHIVED');

        await job.handle({
          now: new Date(`${daysFromToday(181)}T04:00:00.000Z`),
        });
      } finally {
        await deleteConfigVariable({
          input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS' },
        });
      }

      expect((await readContract(incomplete.id)).status).toBe('INCOMPLETE');
      expect(await listTeamViewIds()).toContain(incomplete.id);
      expect((await readContract(expired.id)).status).toBe('ARCHIVED');
      expect(await readVisibility(expired.id)).toBe('UNLISTED');
      expect(await findTasks(expired.viewName)).toMatchObject([
        {
          bodyV2: {
            markdown: expect.stringMatching(
              new RegExp(`caducó el ${expiresOn}[^]*expiresOn`),
            ),
          },
        },
      ]);

      const refused = await publish(
        expired.id,
        buildViewContract({ expiresOn: daysFromToday(-1) }),
      );

      expect(refused.error).toContain('has already passed');
      expect((await readContract(expired.id)).status).toBe('ARCHIVED');
      expect(await readVisibility(expired.id)).toBe('UNLISTED');

      expect(
        (await publish(expired.id, buildViewContract())).error,
      ).toBeUndefined();
      expect((await readContract(expired.id)).status).toBe('VALID');
      expect(await listTeamViewIds()).toContain(expired.id);
    });

    it('R2.1: lists an archived view in the registry only for the member who got it, with its reason, until it is restored', async () => {
      const expiresOn = new Date(Date.now() + 30 * DAY_IN_MS)
        .toISOString()
        .slice(0, 10);
      const ownedByJony = {
        ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JONY,
      };
      const abandoned = await createView('abandoned by its member', {
        ...ownedByJony,
        events: [UNCOVERED_EVENT],
      });
      const expired = await createView('expired of a member', {
        ...ownedByJony,
        expiresOn,
      });
      const viewIds = [abandoned.id, expired.id];

      // Once archived, only their owner can delete them
      for (const createdView of createdViews) {
        if (viewIds.includes(createdView.id)) {
          createdView.token = APPLE_JONY_MEMBER_ACCESS_TOKEN;
        }
      }

      await job.handle({
        now: new Date(new Date(expiresOn).getTime() + DAY_IN_MS),
      });

      const listed = await listArchivedInRegistry(
        APPLE_JONY_MEMBER_ACCESS_TOKEN,
        viewIds,
      );
      const archived = {
        status: 'ARCHIVED',
        statusChangedAt: expect.any(String),
      };

      expect(listed).toHaveLength(2);
      expect(listed).toEqual(
        expect.arrayContaining([
          {
            view: { id: abandoned.id },
            contract: archived,
            archiveReason: 'INCOMPLETE',
          },
          {
            view: { id: expired.id },
            contract: archived,
            archiveReason: 'EXPIRED',
          },
        ]),
      );
      // Another member, even an admin, and another workspace
      expect(
        await listArchivedInRegistry(APPLE_JANE_ADMIN_ACCESS_TOKEN, viewIds),
      ).toEqual([]);
      expect(await listArchivedInRegistry(ycombinatorToken, viewIds)).toEqual(
        [],
      );

      for (const viewId of viewIds) {
        expect(
          await restoreThroughGraphql(viewId, APPLE_JONY_MEMBER_ACCESS_TOKEN),
        ).toBe('VALID');
      }

      expect(
        await listArchivedInRegistry(APPLE_JONY_MEMBER_ACCESS_TOKEN, viewIds),
      ).toEqual([]);
      expect(await listTeamViewIds()).toEqual(expect.arrayContaining(viewIds));
    });

    it('R2.1: leaves out of the registry a view its member made personal on purpose, even past its expiry date', async () => {
      const expiresOn = new Date(Date.now() + 30 * DAY_IN_MS)
        .toISOString()
        .slice(0, 10);
      const { id } = await createView('made personal on purpose', {
        expiresOn,
      });

      await run('update_view', { id, visibility: 'UNLISTED' });
      await job.handle({
        now: new Date(new Date(expiresOn).getTime() + DAY_IN_MS),
      });

      expect((await readContract(id)).status).not.toBe('ARCHIVED');
      // Without a status filter, so that only the archived rule keeps it out
      expect(await listInRegistry(APPLE_JANE_ADMIN_ACCESS_TOKEN, [id])).toEqual(
        [],
      );
    });
  });
});
