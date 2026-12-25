import { randomUUID } from 'node:crypto';

import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { updateOneOperationFactory } from 'test/integration/graphql/utils/update-one-operation-factory.util';
import { findManyObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/find-many-object-metadata.util';
import { createOneView } from 'test/integration/metadata/suites/view/utils/create-one-view.util';
import { destroyOneView } from 'test/integration/metadata/suites/view/utils/destroy-one-view.util';
import { updateOneView } from 'test/integration/metadata/suites/view/utils/update-one-view.util';
import { allowTeamViewsWithoutContract } from 'test/integration/twenty-config/utils/allow-team-views-without-contract.util';
import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { ViewVisibility } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { type DataSource } from 'typeorm';

import { type AddViewContractFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795400000000-add-view-contract';
import { type AddViewContractTaskFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795600000000-add-view-contract-task';
import { type AddViewContractTableCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000001-add-view-contract-table.command';
import { type BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { type AdoptViewContractTasksCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795600000001-adopt-view-contract-tasks.command';
import { type ViewContractFreshnessCronJob } from 'src/engine/metadata-modules/view/crons/view-contract-freshness.cron.job';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

const PREFIX = `Adopt ${randomUUID().slice(0, 8)}`;
const BACKFILL_TITLE = 'Esta vista no tiene contrato: decláralo o se archivará';
const BACKFILL_TITLE_WITHOUT_ARCHIVING =
  'Esta vista no tiene contrato: decláralo';
const OWNER_NOTE = 'Nota del responsable';
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const OPEN_STATUS = expect.not.stringMatching(/^DONE$/);

type ContractOutput = { status: string; lastReviewedAt: string | null };

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  assigneeId: string | null;
  bodyV2: { markdown: string | null } | null;
};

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
      gqlFields:
        'id title status assigneeId createdAt updatedAt bodyV2 { markdown }',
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

const run = async <TResult = { id: string }>(
  toolName: string,
  toolArguments: Record<string, unknown>,
): Promise<TResult> => {
  const output = await executeToolThroughMcp<TResult>({
    toolName,
    toolArguments,
  });

  expect(output.error).toBeUndefined();

  // The metadata tools answer with the bare entity
  return output.result ?? (output as TResult);
};

const readContract = async (viewId: string): Promise<ContractOutput> => {
  const { contract } = await run<{ contract: ContractOutput | null }>(
    'get_view_contract',
    { viewId },
  );

  jestExpectToBeDefined(contract);

  return contract;
};

const withArchiveAfterDays = async (
  value: number,
  callback: () => Promise<void>,
) => {
  await createConfigVariable({
    input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS', value },
  });

  try {
    await callback();
  } finally {
    await deleteConfigVariable({
      input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS' },
    });
  }
};

// Reading a contract selects every column, so it fails when one is missing
const canReadContracts = async () =>
  (
    await executeToolThroughMcp({
      toolName: 'list_view_contracts',
      toolArguments: {},
    })
  ).success;

// The views of this suite are team views made with createView
allowTeamViewsWithoutContract();

describe('2-51 adoption of the view contract tasks (integration)', () => {
  let contractInstanceCommand: AddViewContractFastInstanceCommand;
  let instanceCommand: AddViewContractTaskFastInstanceCommand;
  let tableCommand: AddViewContractTableCommand;
  let adoptCommand: AdoptViewContractTasksCommand;
  let backfillCommand: BackfillViewContractsCommand;
  let job: ViewContractFreshnessCronJob;
  let objectMetadataId: string;
  let createdAgentId: string | undefined;
  const createdViewIds: string[] = [];

  const runInstanceCommand = async (
    direction: 'up' | 'down',
    command: FastInstanceCommand = instanceCommand,
  ) => {
    const queryRunner =
      getAppProviderByClassName<DataSource>('DataSource').createQueryRunner();

    try {
      await command[direction](queryRunner);
    } finally {
      await queryRunner.release();
    }
  };

  // The down() of the first step also clears the marker of the backfill
  const resetContracts = async () => {
    await runInstanceCommand('down', contractInstanceCommand);
    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
  };

  const setContract = (viewId: string, eventNames: string[]) =>
    run('set_view_contract', {
      viewId,
      contract: buildViewContract({
        events: eventNames.map((eventName) => ({ eventName, fieldNames: [] })),
      }),
    });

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
  const createViewSavedBefore = async (
    name: string,
    eventNames = ['proposal sent'],
  ) => {
    const view = await createView(name);

    await setContract(view.id, eventNames);

    const [task] = await findTasks(view.viewName);

    await updateTask(task.id, {
      bodyV2: {
        markdown: `Vista ${view.id}, sin disparador activo para ${eventNames
          .map((eventName) => `«${eventName}»`)
          .join(', ')}.\n\n${OWNER_NOTE}`,
      },
    });

    return { ...view, taskId: task.id };
  };

  beforeAll(async () => {
    contractInstanceCommand = getAppProviderByClassName(
      'AddViewContractFastInstanceCommand',
    );
    instanceCommand = getAppProviderByClassName(
      'AddViewContractTaskFastInstanceCommand',
    );
    tableCommand = getAppProviderByClassName('AddViewContractTableCommand');
    adoptCommand = getAppProviderByClassName('AdoptViewContractTasksCommand');
    backfillCommand = getAppProviderByClassName('BackfillViewContractsCommand');
    job = getAppProviderByClassName('ViewContractFreshnessCronJob');

    const { objects } = await findManyObjectMetadata({
      expectToFail: false,
      input: { filter: {}, paging: { first: 1000 } },
      gqlFields: 'id nameSingular',
    });
    const opportunity = objects.find(
      ({ nameSingular }) => nameSingular === 'opportunity',
    );

    jestExpectToBeDefined(opportunity);
    objectMetadataId = opportunity.id;
  });

  beforeEach(resetContracts);

  afterAll(async () => {
    await resetContracts();

    if (isDefined(createdAgentId)) {
      await run('delete_agent', { id: createdAgentId });
    }

    for (const viewId of createdViewIds) {
      await destroyOneView({ viewId, expectToFail: false });
    }

    for (const text of [PREFIX, BACKFILL_TITLE_WITHOUT_ARCHIVING]) {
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
    const { id, viewName, taskId } = await createViewSavedBefore('reversible');

    await runInstanceCommand('down');
    await runInstanceCommand('down');
    expect(await canReadContracts()).toBe(false);
    // No endpoint tells whether down() dropped every column or only one
    expect(
      await global.testDataSource.query(
        `SELECT "column_name" FROM information_schema.columns
         WHERE "table_schema" = 'core' AND "table_name" = 'viewContract'
           AND "column_name" IN ('selectWarnings', 'statusChangedAt', 'taskBody', 'taskId')`,
      ),
    ).toEqual([]);

    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID, true));
    expect(await canReadContracts()).toBe(false);

    await Promise.all(
      [SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID].map(
        (workspaceId) => adoptCommand.runOnWorkspace(buildArgs(workspaceId)),
      ),
    );
    expect(await canReadContracts()).toBe(true);

    await runInstanceCommand('up');
    expect(await readContract(id)).toMatchObject({ status: 'INCOMPLETE' });
    await setContract(id, []);
    expect(await findTasks(viewName)).toMatchObject([
      { id: taskId, status: 'DONE' },
    ]);
  });

  it('links each INCOMPLETE contract to its open task once, and the task then follows the contract', async () => {
    const saved = await createViewSavedBefore('saved');
    const finished = await createViewSavedBefore('finished');
    const outdated = await createViewSavedBefore('outdated', [
      'opportunity.restored',
      'proposal sent',
    ]);
    const backfilled = await createView('backfilled');

    await updateTask(finished.taskId, { status: 'DONE' });
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const [backfilledTask, ...otherTasks] = await findTasks(
      backfilled.viewName,
    );

    expect(otherTasks).toEqual([]);
    expect(backfilledTask.title).toBe(
      `${BACKFILL_TITLE} («${backfilled.viewName}»)`,
    );
    await updateTask(backfilledTask.id, { bodyV2: { markdown: OWNER_NOTE } });
    await runInstanceCommand('down');

    const views = [
      saved,
      finished,
      outdated,
      { ...backfilled, taskId: backfilledTask.id },
    ];
    const readState = async () => ({
      contracts: await Promise.all(views.map(({ id }) => readContract(id))),
      tasks: await Promise.all(
        views.map(({ viewName }) => findTasks(viewName)),
      ),
    });

    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const adopted = await readState();

    expect(adopted.tasks.flat().map(({ id }) => id)).toEqual(
      views.map(({ taskId }) => taskId),
    );
    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    expect(await readState()).toEqual(adopted);

    ({ id: createdAgentId } = await run('create_agent', {
      label: `${PREFIX} agent`,
      prompt: 'Keep the view up to date.',
      triggers: [
        {
          type: 'DATABASE_EVENT',
          instructions: 'Update the view.',
          settings: { eventName: 'opportunity.restored' },
        },
      ],
    }));
    await job.handle();

    const checked = await readState();
    const outdatedIndex = views.indexOf(outdated);

    // Only the task with something new to say is written, so the notes stay
    expect(checked.tasks.filter((_, index) => index !== outdatedIndex)).toEqual(
      adopted.tasks.filter((_, index) => index !== outdatedIndex),
    );
    expect(checked.tasks[outdatedIndex]).toMatchObject([
      {
        id: outdated.taskId,
        title: `Completa el contrato de la vista «${outdated.viewName}»: sin disparador activo para proposal sent`,
      },
    ]);
    // The backfilled one declares no events, but it declares nothing else either
    expect(checked.contracts.map(({ status }) => status)).toEqual(
      views.map(() => 'INCOMPLETE'),
    );

    // The archive clock starts at the last save, or when the backfill wrote it
    for (const { view, incompleteSince } of [
      { view: saved, incompleteSince: checked.contracts[0].lastReviewedAt },
      {
        view: { ...backfilled, taskId: backfilledTask.id },
        incompleteSince: backfilledTask.createdAt,
      },
    ]) {
      jestExpectToBeDefined(incompleteSince);

      const daysLater = (days: number) =>
        new Date(new Date(incompleteSince).getTime() + days * DAY_IN_MS);

      await job.handle({ now: daysLater(12) });
      expect(await findTasks(view.viewName)).toMatchObject([
        {
          id: view.taskId,
          status: OPEN_STATUS,
          bodyV2: {
            markdown: expect.stringContaining(
              `la vista se archivará el ${daysLater(15).toISOString().slice(0, 10)}`,
            ),
          },
        },
      ]);
    }

    for (const { id, viewName, taskId } of views) {
      await setContract(id, []);
      expect(await findTasks(viewName)).toMatchObject([
        {
          id: taskId,
          status: 'DONE',
          bodyV2: {
            markdown:
              id === finished.id
                ? expect.not.stringContaining('Tarea cerrada automáticamente')
                : expect.stringContaining('Tarea cerrada automáticamente'),
          },
        },
      ]);
    }
  });

  // The setting can change between the backfill and the adoption
  it.each([
    { backfillDays: 0, adoptionDays: 0 },
    { backfillDays: 0, adoptionDays: 14 },
    { backfillDays: 14, adoptionDays: 0 },
  ])(
    'links the task of a backfill run with $backfillDays days when adopting with $adoptionDays',
    async ({ backfillDays, adoptionDays }) => {
      const { id, viewName } = await createView(
        `backfilled ${backfillDays} adopted ${adoptionDays}`,
      );

      await withArchiveAfterDays(backfillDays, () =>
        backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID)),
      );

      const [task, ...otherTasks] = await findTasks(viewName);

      expect(otherTasks).toEqual([]);
      expect(task.title).toBe(
        `${backfillDays === 0 ? BACKFILL_TITLE_WITHOUT_ARCHIVING : BACKFILL_TITLE} («${viewName}»)`,
      );

      await runInstanceCommand('down');
      await withArchiveAfterDays(adoptionDays, () =>
        adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID)),
      );
      await setContract(id, []);

      // Only a linked task is closed by the contract
      expect(await findTasks(viewName)).toMatchObject([
        { id: task.id, status: 'DONE' },
      ]);
    },
  );

  it('links each of two views with the same name to the task of its own owner', async () => {
    const mine = await createView('same name');
    const { data } = await createOneView({
      expectToFail: false,
      input: {
        name: mine.viewName,
        icon: 'IconList',
        objectMetadataId,
        visibility: ViewVisibility.UNLISTED,
      },
      gqlFields: 'id',
      token: APPLE_JONY_MEMBER_ACCESS_TOKEN,
    });
    const viewIdByOwnerId = {
      [WORKSPACE_MEMBER_DATA_SEED_IDS.JANE]: mine.id,
      [WORKSPACE_MEMBER_DATA_SEED_IDS.JONY]: data.createView.id,
    };

    createdViewIds.push(data.createView.id);
    await updateOneView({
      viewId: data.createView.id,
      input: { id: data.createView.id, visibility: ViewVisibility.WORKSPACE },
      expectToFail: false,
    });
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const tasks = await findTasks(mine.viewName);

    expect(tasks.map(({ assigneeId }) => assigneeId).sort()).toEqual(
      Object.keys(viewIdByOwnerId).sort(),
    );

    // The newest task goes first, so one of the two orders crosses them
    for (const newestTask of tasks) {
      for (const { id } of tasks) {
        await updateTask(id, {
          createdAt: new Date(
            Date.now() - (id === newestTask.id ? 0 : DAY_IN_MS),
          ).toISOString(),
        });
      }

      await runInstanceCommand('down');

      for (let runCount = 0; runCount < 2; runCount++) {
        await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

        // No endpoint returns the task of a contract
        const links = await global.testDataSource.query(
          `SELECT "viewId", "taskId" FROM "core"."viewContract"
           WHERE "workspaceId" = $1 AND "viewId" = ANY($2)`,
          [SEED_APPLE_WORKSPACE_ID, Object.values(viewIdByOwnerId)],
        );

        expect(links).toHaveLength(2);
        expect(links).toEqual(
          expect.arrayContaining(
            tasks.map(({ id, assigneeId }) => ({
              viewId: viewIdByOwnerId[assigneeId ?? ''],
              taskId: id,
            })),
          ),
        );
      }
    }
  });

  it('stops mentioning archiving in a task that gave the date once the variable is 0', async () => {
    const { viewName } = await createView('no longer archived');

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    await adoptCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const now = new Date(Date.now() + 12 * DAY_IN_MS);

    await job.handle({ now });

    const [warnedTask] = await findTasks(viewName);

    expect(warnedTask).toMatchObject({
      title: `${BACKFILL_TITLE} («${viewName}»)`,
      bodyV2: { markdown: expect.stringContaining('se archivará el') },
    });

    await withArchiveAfterDays(0, () => job.handle({ now }));

    expect(await findTasks(viewName)).toMatchObject([
      {
        id: warnedTask.id,
        title: `${BACKFILL_TITLE_WITHOUT_ARCHIVING} («${viewName}»)`,
        bodyV2: { markdown: expect.not.stringContaining('archivará') },
      },
    ]);
  });
});
