import { randomUUID } from 'node:crypto';

import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { updateOneOperationFactory } from 'test/integration/graphql/utils/update-one-operation-factory.util';
import { createOneView } from 'test/integration/metadata/suites/view/utils/create-one-view.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { type DataSource } from 'typeorm';

import { type AddViewContractTaskFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795600000000-add-view-contract-task';
import { type BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { type AdoptViewContractTasksCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795600000001-adopt-view-contract-tasks.command';
import { BACKFILL_VIEW_CONTRACTS_MARKER_KEY } from 'src/database/commands/upgrade-version-command/2-51/constants/backfill-view-contracts-marker-key.constant';
import { type ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

const PREFIX = `Adopt ${randomUUID().slice(0, 8)}`;
const BACKFILL_TITLE = 'Esta vista no tiene contrato: decláralo o se archivará';
const TASK_COLUMNS = [
  'selectWarnings',
  'statusChangedAt',
  'taskBody',
  'taskId',
];

type TaskRecord = { id: string; title: string; status: string };

const buildArgs = (workspaceId: string, dryRun = false) => ({
  workspaceId,
  options: { dryRun },
  index: 0,
  total: 1,
});

const findTasks = async (viewName: string): Promise<TaskRecord[]> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id title status',
      filter: { title: { like: `%«${viewName}»%` } },
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: TaskRecord }) => node,
  );
};

const updateTask = async (recordId: string, data: object) => {
  const response = await makeGraphqlApiRequest(
    updateOneOperationFactory({
      objectMetadataSingularName: 'task',
      gqlFields: 'id',
      recordId,
      data,
    }),
  );

  expect(response.body.errors).toBeUndefined();
};

const readContracts = () =>
  global.testDataSource.query(
    `SELECT * FROM core."viewContract" WHERE "workspaceId" = $1 ORDER BY "viewId"`,
    [SEED_APPLE_WORKSPACE_ID],
  );

const readContract = async (viewId: string) =>
  (await readContracts()).find(
    (contract: { viewId: string }) => contract.viewId === viewId,
  );

const readTaskColumns = async () =>
  (
    await global.testDataSource.query(
      `SELECT "column_name" AS "name" FROM information_schema.columns
       WHERE "table_schema" = 'core' AND "table_name" = 'viewContract'
         AND "column_name" = ANY($1)
       ORDER BY 1`,
      [TASK_COLUMNS],
    )
  ).map(({ name }: { name: string }) => name);

describe('2-51 adoption of the view contract tasks (integration)', () => {
  let instanceCommand: AddViewContractTaskFastInstanceCommand;
  let adoptCommand: AdoptViewContractTasksCommand;
  let backfillCommand: BackfillViewContractsCommand;
  let job: ViewContractFreshnessCronJob;
  let objectMetadataId: string;
  const createdViewIds: string[] = [];

  const runInstanceCommand = async (direction: 'up' | 'down') => {
    const queryRunner =
      getAppProviderByClassName<DataSource>('DataSource').createQueryRunner();

    try {
      await instanceCommand[direction](queryRunner);
    } finally {
      await queryRunner.release();
    }
  };

  const setContract = async (viewId: string, eventNames: string[]) => {
    const { error } = await executeToolThroughMcp({
      toolName: 'set_view_contract',
      toolArguments: {
        viewId,
        contract: buildViewContract({
          events: eventNames.map((eventName) => ({
            eventName,
            fieldNames: [],
          })),
        }),
      },
    });

    expect(error).toBeUndefined();
  };

  const createView = async (name: string) => {
    const viewName = `${PREFIX} ${name}`;
    const { data, errors } = await createOneView({
      expectToFail: false,
      input: { name: viewName, icon: 'IconList', objectMetadataId },
      gqlFields: 'id',
    });

    expect(errors).toBeUndefined();
    createdViewIds.push(data.createView.id);

    return { id: data.createView.id, viewName };
  };

  // The task a save left before this step: linked to its view by its body only
  const createViewSavedBefore = async (name: string) => {
    const view = await createView(name);

    await setContract(view.id, ['proposal sent']);

    const [task] = await findTasks(view.viewName);

    await updateTask(task.id, {
      bodyV2: {
        markdown: `Vista ${view.id}, sin disparador activo para «proposal sent».`,
      },
    });

    return { ...view, taskId: task.id };
  };

  beforeAll(async () => {
    instanceCommand = getAppProviderByClassName(
      'AddViewContractTaskFastInstanceCommand',
    );
    adoptCommand = getAppProviderByClassName('AdoptViewContractTasksCommand');
    backfillCommand = getAppProviderByClassName('BackfillViewContractsCommand');
    job = getAppProviderByClassName('ViewContractFreshnessCronJob');
    [{ id: objectMetadataId }] = await global.testDataSource.query(
      `SELECT "id" FROM core."objectMetadata"
       WHERE "nameSingular" = 'opportunity' AND "workspaceId" = $1`,
      [SEED_APPLE_WORKSPACE_ID],
    );
  });

  afterAll(async () => {
    await runInstanceCommand('up');
    await global.testDataSource.query(
      `DELETE FROM core."viewContract" WHERE "workspaceId" = $1`,
      [SEED_APPLE_WORKSPACE_ID],
    );
    await global.testDataSource.query(
      `DELETE FROM core."keyValuePair" WHERE "key" = $1 AND "workspaceId" = $2`,
      [BACKFILL_VIEW_CONTRACTS_MARKER_KEY, SEED_APPLE_WORKSPACE_ID],
    );

    for (const id of createdViewIds) {
      await executeToolThroughMcp({
        toolName: 'delete_view',
        toolArguments: { id },
        token: APPLE_JANE_ADMIN_ACCESS_TOKEN,
      });
    }

    for (const text of [PREFIX, BACKFILL_TITLE]) {
      await makeGraphqlApiRequest(
        destroyManyOperationFactory({
          objectMetadataSingularName: 'task',
          objectMetadataPluralName: 'tasks',
          gqlFields: 'id',
          filter: { title: { like: `%${text}%` } },
        }),
      );
    }
  });

  it('adds the columns, changes nothing the second time and is reversible', async () => {
    await runInstanceCommand('down');
    await runInstanceCommand('down');
    expect(await readTaskColumns()).toEqual([]);

    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID, true));
    expect(await readTaskColumns()).toEqual([]);

    await Promise.all(
      [SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID].map(
        (workspaceId) => adoptCommand.runOnWorkspace(buildArgs(workspaceId)),
      ),
    );
    expect(await readTaskColumns()).toEqual(TASK_COLUMNS);

    await runInstanceCommand('down');
    await runInstanceCommand('up');
    await runInstanceCommand('up');
    expect(await readTaskColumns()).toEqual(TASK_COLUMNS);
  });

  it('links each INCOMPLETE contract to its open task once, and the task then follows the contract', async () => {
    const saved = await createViewSavedBefore('saved');
    const finished = await createViewSavedBefore('finished');
    const backfilled = await createView('backfilled');

    await updateTask(finished.taskId, { status: 'DONE' });
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    await runInstanceCommand('down');

    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const contracts = await readContracts();
    const [backfilledTask] = await findTasks(backfilled.viewName);
    const savedContract = await readContract(saved.id);
    const backfilledContract = await readContract(backfilled.id);

    expect(savedContract.taskId).toBe(saved.taskId);
    expect(savedContract.statusChangedAt).toEqual(savedContract.lastReviewedAt);
    expect((await readContract(finished.id)).taskId).toBeNull();
    expect(backfilledContract.taskId).toBe(backfilledTask.id);
    expect(backfilledContract.statusChangedAt).toEqual(
      backfilledContract.createdAt,
    );

    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    expect(await readContracts()).toEqual(contracts);

    // It declares no events, but it declares nothing else either
    await job.handle();
    expect((await readContract(backfilled.id)).status).toBe('INCOMPLETE');

    for (const { id, viewName, taskId } of [
      saved,
      { ...backfilled, taskId: backfilledTask.id },
    ]) {
      expect(await findTasks(viewName)).toMatchObject([
        { id: taskId, status: 'TODO' },
      ]);

      await setContract(id, []);
      expect(await findTasks(viewName)).toMatchObject([
        { id: taskId, status: 'DONE' },
      ]);
    }
  });
});
