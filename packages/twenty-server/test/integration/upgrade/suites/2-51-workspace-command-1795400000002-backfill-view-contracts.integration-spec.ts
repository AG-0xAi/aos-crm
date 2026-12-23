import { randomUUID } from 'node:crypto';

import { makeRestApiRequest } from 'test/integration/rest/utils/make-rest-api-request.util';
import { createOneView } from 'test/integration/metadata/suites/view/utils/create-one-view.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { type DataSource } from 'typeorm';

import { type AddViewContractFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795400000000-add-view-contract';
import { type AddViewContractTableCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000001-add-view-contract-table.command';
import { type BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import {
  type UpgradeSequenceReaderService,
  type WorkspaceUpgradeStep,
} from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

const PREFIX = `Backfill ${randomUUID().slice(0, 8)}`;
const TASK_TITLE_PREFIX =
  'Esta vista no tiene contrato: decláralo o se archivará';
const APPLE_SCHEMA = getWorkspaceSchemaName(SEED_APPLE_WORKSPACE_ID);

const buildArgs = (workspaceId: string, dryRun = false) => ({
  workspaceId,
  options: { dryRun },
  index: 0,
  total: 1,
});

const query = (sql: string, parameters: unknown[] = []) =>
  global.testDataSource.query(sql, parameters);

const tableExists = async () => {
  const [{ exists }] = await query(
    `SELECT to_regclass('core."viewContract"') IS NOT NULL AS "exists"`,
  );

  return exists;
};

const findContracts = (workspaceId: string) =>
  query(
    `SELECT c."viewId", c."status", c."purpose", c."ownerWorkspaceMemberId", a."name" AS "application", v."isSystemSideEffect", v."visibility"
     FROM core."viewContract" c
     JOIN core."view" v ON v."id" = c."viewId"
     JOIN core."application" a ON a."id" = v."applicationId"
     WHERE c."workspaceId" = $1`,
    [workspaceId],
  );

const findTasks = () =>
  query(
    `SELECT "title", "assigneeId", "status" FROM "${APPLE_SCHEMA}"."task" WHERE "title" LIKE $1`,
    [`${TASK_TITLE_PREFIX}%`],
  );

describe('2-51 view contract steps (integration)', () => {
  let instanceCommand: AddViewContractFastInstanceCommand;
  let tableCommand: AddViewContractTableCommand;
  let backfillCommand: BackfillViewContractsCommand;
  let objectMetadataId: string;
  const viewIds: string[] = [];

  const runDown = async () => {
    const queryRunner =
      getAppProviderByClassName<DataSource>('DataSource').createQueryRunner();

    try {
      await instanceCommand.down(queryRunner);
    } finally {
      await queryRunner.release();
    }
  };

  beforeAll(async () => {
    instanceCommand = getAppProviderByClassName(
      'AddViewContractFastInstanceCommand',
    );
    tableCommand = getAppProviderByClassName('AddViewContractTableCommand');
    backfillCommand = getAppProviderByClassName('BackfillViewContractsCommand');

    [{ id: objectMetadataId }] = await query(
      `SELECT "id" FROM core."objectMetadata" WHERE "workspaceId" = $1 AND "nameSingular" = 'opportunity'`,
      [SEED_APPLE_WORKSPACE_ID],
    );

    for (const name of ['by a member', 'also by a member']) {
      const { data } = await createOneView({
        expectToFail: false,
        input: {
          name: `${PREFIX} ${name}`,
          icon: 'IconList',
          objectMetadataId,
        },
        gqlFields: 'id',
      });

      viewIds.push(data.createView.id);
    }

    // REST does not record a creator, as when the creator has left
    const { body } = await makeRestApiRequest({
      method: 'post',
      path: '/metadata/views',
      body: {
        name: `${PREFIX} without a creator`,
        icon: 'IconList',
        objectMetadataId,
      },
    });

    viewIds.push(body.id);

    await query(
      `UPDATE core."view" SET "createdByUserWorkspaceId" = (
         SELECT "id" FROM core."userWorkspace" WHERE "workspaceId" = $2
         AND "userId" = (SELECT "userId" FROM "${APPLE_SCHEMA}"."workspaceMember" WHERE "id" = $3))
       WHERE "id" = $1`,
      [
        viewIds[1],
        SEED_APPLE_WORKSPACE_ID,
        WORKSPACE_MEMBER_DATA_SEED_IDS.JONY,
      ],
    );
    await getAppProviderByClassName<{
      invalidateAndRecompute: (
        workspaceId: string,
        keys: string[],
      ) => Promise<void>;
    }>('WorkspaceCacheService').invalidateAndRecompute(
      SEED_APPLE_WORKSPACE_ID,
      ['flatViewMaps'],
    );
  });

  afterAll(async () => {
    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    await query(`DELETE FROM core."viewContract"`);
    await query(
      `DELETE FROM core."keyValuePair" WHERE "key" = 'betty.backfill-view-contracts'`,
    );
    await query(`DELETE FROM "${APPLE_SCHEMA}"."task" WHERE "title" LIKE $1`, [
      `${TASK_TITLE_PREFIX}%`,
    ]);

    for (const id of viewIds) {
      await makeRestApiRequest({
        method: 'delete',
        path: `/metadata/views/${id}`,
      });
    }
  });

  it('R1.1: is pending on the beta, whose cursor is past the 2.51 instance commands', () => {
    const reader = getAppProviderByClassName<UpgradeSequenceReaderService>(
      'UpgradeSequenceReaderService',
    );
    const sequence = reader.getUpgradeSequence();
    const betaCursor = sequence.find(({ name }) =>
      name.endsWith('_1795300000001'),
    ) as WorkspaceUpgradeStep;

    expect(
      reader
        .getPendingWorkspaceCommands({
          workspaceCommands: reader.collectWorkspaceCommandsStartingFrom({
            sequence,
            fromWorkspaceCommand: betaCursor,
          }),
          workspaceCursor: { name: betaCursor.name, status: 'completed' },
        })
        .slice(0, 2)
        .map(({ name }) => name),
    ).toEqual([
      '2.51.0_AddViewContractTableCommand_1795400000001',
      '2.51.0_BackfillViewContractsCommand_1795400000002',
    ]);
  });

  it('R1.1: creates the table, changes nothing the second time and is reversible', async () => {
    await runDown();
    expect(await tableExists()).toBe(false);

    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID, true));
    expect(await tableExists()).toBe(false);

    await Promise.all(
      [SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID].map(
        (workspaceId) => tableCommand.runOnWorkspace(buildArgs(workspaceId)),
      ),
    );
    expect(await tableExists()).toBe(true);

    await query(
      `INSERT INTO core."viewContract" ("workspaceId", "viewId", "status") VALUES ($1, $2, 'VALID')`,
      [SEED_APPLE_WORKSPACE_ID, viewIds[0]],
    );
    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    expect(await findContracts(SEED_APPLE_WORKSPACE_ID)).toHaveLength(1);

    await runDown();
    expect(await tableExists()).toBe(false);
    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
  });

  it('R4.1: gives each hand-made team view one INCOMPLETE contract and one task', async () => {
    const args = buildArgs(SEED_APPLE_WORKSPACE_ID);

    await backfillCommand.runOnWorkspace(
      buildArgs(SEED_APPLE_WORKSPACE_ID, true),
    );
    expect(await findContracts(SEED_APPLE_WORKSPACE_ID)).toEqual([]);

    await Promise.all([
      backfillCommand.runOnWorkspace(args),
      backfillCommand.runOnWorkspace(args),
    ]);
    await backfillCommand.runOnWorkspace(args);

    const contracts = await findContracts(SEED_APPLE_WORKSPACE_ID);
    const tasks = await findTasks();

    const expectedOwners = [
      { name: 'by a member', owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE },
      { name: 'also by a member', owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JONY },
      { name: 'without a creator', owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE },
    ];

    for (const [index, { name, owner }] of expectedOwners.entries()) {
      expect(
        contracts.filter(
          ({ viewId }: { viewId: string }) => viewId === viewIds[index],
        ),
      ).toEqual([
        expect.objectContaining({
          status: 'INCOMPLETE',
          purpose: null,
          ownerWorkspaceMemberId: owner,
        }),
      ]);
      expect(
        tasks.filter(
          ({ title }: { title: string }) =>
            title === `${TASK_TITLE_PREFIX} («${PREFIX} ${name}»)`,
        ),
      ).toEqual([
        { title: expect.any(String), assigneeId: owner, status: 'TODO' },
      ]);
    }

    expect(tasks).toHaveLength(contracts.length);
    expect(
      contracts.filter(
        ({
          application,
          isSystemSideEffect,
          visibility,
        }: {
          application: string;
          isSystemSideEffect: boolean;
          visibility: string;
        }) =>
          application === 'Standard' ||
          isSystemSideEffect ||
          visibility !== 'WORKSPACE',
      ),
    ).toEqual([]);
    expect(await findContracts(SEED_YCOMBINATOR_WORKSPACE_ID)).toEqual([]);
  });

  it('R4.1: does not come back for a view created after it ran', async () => {
    await query(`DELETE FROM core."viewContract" WHERE "viewId" = $1`, [
      viewIds[0],
    ]);
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    expect(
      (await findContracts(SEED_APPLE_WORKSPACE_ID)).map(
        ({ viewId }: { viewId: string }) => viewId,
      ),
    ).not.toContain(viewIds[0]);
  });
});
