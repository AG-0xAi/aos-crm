import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { createOneOperationFactory } from 'test/integration/graphql/utils/create-one-operation-factory.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyApplications } from 'test/integration/graphql/utils/find-many-applications.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { buildBaseManifest } from 'test/integration/metadata/suites/application/utils/build-base-manifest.util';
import { cleanupApplicationAndAppRegistration } from 'test/integration/metadata/suites/application/utils/cleanup-application-and-app-registration.util';
import { createAppTarball } from 'test/integration/metadata/suites/application/utils/create-app-tarball.util';
import { grantWorkspaceAccessToRegistration } from 'test/integration/metadata/suites/application/utils/grant-workspace-access-to-registration.util';
import { installApplication } from 'test/integration/metadata/suites/application/utils/install-application.util';
import { uploadAppTarball } from 'test/integration/metadata/suites/application/utils/upload-app-tarball.util';
import {
  createTestDashboardWithGraphQL,
  destroyDashboardWithGraphQL,
} from 'test/integration/metadata/suites/dashboard/utils/dashboard-graphql.util';
import { findManyFieldsMetadata } from 'test/integration/metadata/suites/field-metadata/utils/find-many-fields-metadata.util';
import { updateOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/update-one-field-metadata.util';
import { findManyObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/find-many-object-metadata.util';
import { updateOneObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/update-one-object-metadata.util';
import { createOnePageLayoutTab } from 'test/integration/metadata/suites/page-layout-tab/utils/create-one-page-layout-tab.util';
import { createOnePageLayoutWidget } from 'test/integration/metadata/suites/page-layout-widget/utils/create-one-page-layout-widget.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { createOneView } from 'test/integration/metadata/suites/view/utils/create-one-view.util';
import { destroyOneView } from 'test/integration/metadata/suites/view/utils/destroy-one-view.util';
import { findViews } from 'test/integration/metadata/suites/view/utils/find-views.util';
import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { allowTeamViewsWithoutContract } from 'test/integration/twenty-config/utils/allow-team-views-without-contract.util';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  PageLayoutTabLayoutMode,
  ViewType,
  ViewVisibility,
  WidgetType,
} from 'twenty-shared/types';
import { type DataSource } from 'typeorm';

import { type AddViewContractFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-instance-command-fast-1795400000000-add-view-contract';
import { type AddViewContractTableCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000001-add-view-contract-table.command';
import { type BackfillViewContractsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795400000002-backfill-view-contracts.command';
import { type AdoptViewContractTasksCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795600000001-adopt-view-contract-tasks.command';
import { BACKFILL_VIEW_CONTRACTS_MARKER_KEY } from 'src/database/commands/upgrade-version-command/2-51/constants/backfill-view-contracts-marker-key.constant';
import { POSTGRESQL_ERROR_CODES } from 'src/engine/api/graphql/workspace-query-runner/constants/postgres-error-codes.constants';
import {
  type UpgradeSequenceReaderService,
  type WorkspaceUpgradeStep,
} from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';
import { WidgetConfigurationType } from 'src/engine/metadata-modules/page-layout-widget/enums/widget-configuration-type.type';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { type WorkspaceEventEmitter } from 'src/engine/workspace-event-emitter/workspace-event-emitter';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

allowTeamViewsWithoutContract();

const PREFIX = `Backfill ${randomUUID().slice(0, 8)}`;
const APP_ID = randomUUID();
const APP_VIEW_NAME = `${PREFIX} of an installed app`;
const INITIAL_VIEW_NAME = 'All Companies';
const TASK_TITLE_PREFIX =
  'Esta vista no tiene contrato: decláralo o se archivará';
const TASK_TITLE_PREFIX_WITHOUT_ARCHIVING =
  'Esta vista no tiene contrato: decláralo';
const TASK_FILTER = {
  title: { like: `${TASK_TITLE_PREFIX_WITHOUT_ARCHIVING}%` },
};

type ListedView = {
  viewId: string;
  viewName: string;
  contractStatus: string | null;
  ownerWorkspaceMemberId: string | null;
};

type ViewContractOutput = {
  viewName: string;
  contract: {
    status: string;
    purpose: string | null;
    ownerWorkspaceMemberId: string | null;
  } | null;
};

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  assigneeId: string | null;
};

const buildArgs = (workspaceId: string, dryRun = false) => ({
  workspaceId,
  options: { dryRun },
  index: 0,
  total: 1,
});

const run = async <TResult>(
  toolName: string,
  toolArguments: Record<string, unknown> = {},
  token?: string,
): Promise<TResult> => {
  const output = await executeToolThroughMcp<TResult>({
    toolName,
    toolArguments,
    token,
  });

  expect(output.error).toBeUndefined();
  jestExpectToBeDefined(output.result);

  return output.result;
};

const listViews = async (token?: string) =>
  (await run<{ views: ListedView[] }>('list_view_contracts', {}, token)).views;

const getContract = async (viewId: string, token?: string) =>
  (await run<ViewContractOutput>('get_view_contract', { viewId }, token))
    .contract;

const canReadContracts = async () =>
  (
    await executeToolThroughMcp({
      toolName: 'list_view_contracts',
      toolArguments: {},
    })
  ).success;

const findTasks = async (): Promise<TaskRecord[]> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id title status assigneeId',
      filter: TASK_FILTER,
      first: 200,
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: TaskRecord }) => node,
  );
};

const findTrashedTaskIds = async (): Promise<string[]> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id',
      filter: { ...TASK_FILTER, deletedAt: { is: 'NOT_NULL' } },
      first: 200,
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: { id: string } }) => node.id,
  );
};

const createTask = async (title: string): Promise<string> => {
  const response = await makeGraphqlApiRequest(
    createOneOperationFactory({
      objectMetadataSingularName: 'task',
      gqlFields: 'id',
      data: { title },
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.createTask.id;
};

const query = (sql: string, parameters?: unknown[]) =>
  getAppProviderByClassName<DataSource>('DataSource').query(sql, parameters);

const findMarkers = () =>
  query(
    `SELECT "value" FROM "core"."keyValuePair" WHERE "key" = $1 AND "workspaceId" = $2`,
    [BACKFILL_VIEW_CONTRACTS_MARKER_KEY, SEED_APPLE_WORKSPACE_ID],
  );

const destroyTasks = async () => {
  const response = await makeGraphqlApiRequest(
    destroyManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'id',
      filter: TASK_FILTER,
    }),
  );

  expect(response.body.errors).toBeUndefined();
};

describe('2-51 view contract steps (integration)', () => {
  let instanceCommand: AddViewContractFastInstanceCommand;
  let tableCommand: AddViewContractTableCommand;
  let backfillCommand: BackfillViewContractsCommand;
  let adoptCommand: AdoptViewContractTasksCommand;
  let objectMetadataId: string;
  let standardViewId: string;
  let unlistedViewId: string;
  let exemptViewIds: string[];
  let appViewId: string;
  let widgetViewId: string;
  let orphanWidgetViewId: string;
  let initialViewId: string;
  let dashboardId: string;
  let handMadeViews: { id: string; name: string; owner: string }[];
  const createdViewIds: string[] = [];

  const createView = async ({
    name,
    token,
    visibility,
    type,
    viewObjectMetadataId = objectMetadataId,
  }: {
    name: string;
    token?: string;
    visibility?: ViewVisibility;
    type?: ViewType;
    viewObjectMetadataId?: string;
  }): Promise<string> => {
    const { data, errors } = await createOneView({
      expectToFail: false,
      input: {
        name: `${PREFIX} ${name}`,
        icon: 'IconList',
        objectMetadataId: viewObjectMetadataId,
        visibility,
        type,
      },
      gqlFields: 'id',
      token,
    });

    expect(errors).toBeUndefined();
    createdViewIds.push(data.createView.id);

    return data.createView.id;
  };

  const installAppWithTeamView = async (): Promise<string> => {
    const manifest = buildBaseManifest({
      appId: APP_ID,
      roleId: randomUUID(),
      overrides: {
        views: [
          {
            universalIdentifier: randomUUID(),
            name: APP_VIEW_NAME,
            objectUniversalIdentifier:
              STANDARD_OBJECTS.opportunity.universalIdentifier,
            type: ViewType.TABLE,
            icon: 'IconList',
            position: 0,
            visibility: ViewVisibility.WORKSPACE,
          },
        ],
      },
    });
    const { errors: uploadErrors } = await uploadAppTarball({
      tarballBuffer: await createAppTarball({
        'manifest.json': JSON.stringify(manifest),
        'package.json': JSON.stringify({
          name: 'test-app-with-team-view',
          version: '1.0.0',
        }),
      }),
      universalIdentifier: APP_ID,
    });

    expect(uploadErrors).toBeUndefined();
    await grantWorkspaceAccessToRegistration({ universalIdentifier: APP_ID });

    const { errors: installErrors } = await installApplication({
      input: { universalIdentifier: APP_ID },
    });

    expect(installErrors).toBeUndefined();

    const appView = (await listViews()).find(
      ({ viewName }) => viewName === APP_VIEW_NAME,
    );

    jestExpectToBeDefined(appView);

    return appView.viewId;
  };

  const showViewInDashboard = async (viewId: string): Promise<string> => {
    const { id, pageLayoutId } = await createTestDashboardWithGraphQL({
      title: `${PREFIX} dashboard`,
    });

    jestExpectToBeDefined(pageLayoutId);

    const { data: tabData } = await createOnePageLayoutTab({
      expectToFail: false,
      input: { title: 'Tables', pageLayoutId },
    });
    const { errors } = await createOnePageLayoutWidget({
      expectToFail: false,
      input: {
        title: 'Opportunities',
        type: WidgetType.RECORD_TABLE,
        pageLayoutTabId: tabData.createPageLayoutTab.id,
        objectMetadataId,
        position: {
          layoutMode: PageLayoutTabLayoutMode.GRID,
          row: 0,
          column: 0,
          rowSpan: 4,
          columnSpan: 6,
        },
        configuration: {
          configurationType: WidgetConfigurationType.RECORD_TABLE,
          viewId,
        },
      },
    });

    expect(errors).toBeUndefined();

    return id;
  };

  const runDown = async () => {
    const queryRunner =
      getAppProviderByClassName<DataSource>('DataSource').createQueryRunner();

    try {
      await instanceCommand.down(queryRunner);
    } finally {
      await queryRunner.release();
    }
  };

  // The contract entity also reads the columns the later step adds
  const createTable = async (workspaceId: string) => {
    await tableCommand.runOnWorkspace(buildArgs(workspaceId));
    await adoptCommand.runOnWorkspace(buildArgs(workspaceId));
  };

  // down() also clears the markers and its tasks, so the backfill can run again
  const resetContracts = async () => {
    await runDown();
    await createTable(SEED_APPLE_WORKSPACE_ID);
    await destroyTasks();
  };

  const expectOneContractAndTaskPerHandMadeView = async (
    expectedTaskStatus = 'TODO',
  ) => {
    const listedViews = await listViews();
    const tasks = await findTasks();

    for (const { id, name, owner } of handMadeViews) {
      expect(listedViews.filter(({ viewId }) => viewId === id)).toEqual([
        {
          viewId: id,
          viewName: name,
          contractStatus: 'INCOMPLETE',
          ownerWorkspaceMemberId: owner,
        },
      ]);
      expect(await getContract(id)).toMatchObject({
        status: 'INCOMPLETE',
        purpose: null,
        ownerWorkspaceMemberId: owner,
      });
      expect(
        tasks.filter(
          ({ title }) => title === `${TASK_TITLE_PREFIX} («${name}»)`,
        ),
      ).toEqual([
        {
          id: expect.any(String),
          title: expect.any(String),
          status: expectedTaskStatus,
          assigneeId: owner,
        },
      ]);
    }

    for (const viewId of [
      appViewId,
      widgetViewId,
      orphanWidgetViewId,
      initialViewId,
    ]) {
      expect(listedViews).toContainEqual(
        expect.objectContaining({ viewId, contractStatus: null }),
      );
      expect(await getContract(viewId)).toBeNull();
    }

    expect(tasks).toHaveLength(
      listedViews.filter(({ contractStatus }) => contractStatus !== null)
        .length,
    );
    for (const excludedName of [
      APP_VIEW_NAME,
      `${PREFIX} of a widget`,
      `${PREFIX} of a deleted widget`,
      INITIAL_VIEW_NAME,
    ]) {
      expect(tasks.filter(({ title }) => title.includes(excludedName))).toEqual(
        [],
      );
    }

    expect(await getContract(standardViewId)).toBeNull();
    expect(
      await getContract(unlistedViewId, APPLE_JANE_ADMIN_ACCESS_TOKEN),
    ).toBeNull();
    expect(
      listedViews.filter(({ viewId }) => exemptViewIds.includes(viewId)),
    ).toEqual([]);

    return { listedViews, tasks };
  };

  beforeAll(async () => {
    instanceCommand = getAppProviderByClassName(
      'AddViewContractFastInstanceCommand',
    );
    tableCommand = getAppProviderByClassName('AddViewContractTableCommand');
    backfillCommand = getAppProviderByClassName('BackfillViewContractsCommand');
    adoptCommand = getAppProviderByClassName('AdoptViewContractTasksCommand');

    const { data: applicationData } = await findManyApplications({
      expectToFail: false,
      accessToken: APPLE_JANE_ADMIN_ACCESS_TOKEN,
    });
    const standardApplicationId = applicationData.findManyApplications.find(
      ({ name }) => name === 'Standard',
    )?.id;

    jestExpectToBeDefined(standardApplicationId);

    const { data: viewData } = await findViews({
      expectToFail: false,
      gqlFields:
        'id type visibility applicationId isSystemSideEffect objectMetadataId',
    });
    const exemptViews = viewData.getViews.filter(
      ({ applicationId, isSystemSideEffect }) =>
        applicationId === standardApplicationId || isSystemSideEffect,
    );
    const { views: opportunityViews } = await run<{ views: { id: string }[] }>(
      'get_views',
      { objectNameSingular: 'opportunity' },
    );
    const standardView = exemptViews.find(
      ({ id, applicationId, type, visibility }) =>
        applicationId === standardApplicationId &&
        type === 'TABLE' &&
        visibility === 'WORKSPACE' &&
        opportunityViews.some((view) => view.id === id),
    );

    jestExpectToBeDefined(standardView);
    exemptViewIds = exemptViews.map(({ id }) => id);
    standardViewId = standardView.id;
    objectMetadataId = standardView.objectMetadataId;

    handMadeViews = [];

    for (const { name, token, owner } of [
      {
        name: 'by the admin',
        token: APPLE_JANE_ADMIN_ACCESS_TOKEN,
        owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
      },
      {
        name: 'by a member',
        token: APPLE_JONY_MEMBER_ACCESS_TOKEN,
        owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JONY,
      },
      // An API key is not a member, so the first admin gets the view
      {
        name: 'by an API key',
        token: API_KEY_ACCESS_TOKEN,
        owner: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
      },
    ]) {
      handMadeViews.push({
        id: await createView({ name, token }),
        name: `${PREFIX} ${name}`,
        owner,
      });
    }

    unlistedViewId = await createView({
      name: 'unlisted',
      visibility: ViewVisibility.UNLISTED,
    });
    widgetViewId = await createView({
      name: 'of a widget',
      visibility: ViewVisibility.WORKSPACE,
    });
    orphanWidgetViewId = await createView({
      name: 'of a deleted widget',
      visibility: ViewVisibility.WORKSPACE,
      type: ViewType.TABLE_WIDGET,
    });
    dashboardId = await showViewInDashboard(widgetViewId);
    appViewId = await installAppWithTeamView();

    const initialView = (await listViews()).find(
      ({ viewName }) => viewName === INITIAL_VIEW_NAME,
    );

    jestExpectToBeDefined(initialView);
    initialViewId = initialView.viewId;
  }, 120000);

  beforeEach(resetContracts);

  afterAll(async () => {
    await resetContracts();
    await destroyDashboardWithGraphQL(dashboardId);
    await cleanupApplicationAndAppRegistration({
      applicationUniversalIdentifier: APP_ID,
    });

    for (const viewId of createdViewIds) {
      await destroyOneView({ viewId, expectToFail: false });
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
    const [{ id: viewId }] = handMadeViews;

    await runDown();
    expect(await canReadContracts()).toBe(false);

    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID, true));
    expect(await canReadContracts()).toBe(false);

    await Promise.all(
      [SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID].map(createTable),
    );
    expect(await canReadContracts()).toBe(true);

    await run('set_view_contract', { viewId, contract: buildViewContract() });

    const contract = await getContract(viewId);

    expect(contract).toMatchObject({ status: 'VALID' });
    await tableCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    expect(await getContract(viewId)).toEqual(contract);

    await runDown();
    expect(await canReadContracts()).toBe(false);
  });

  it('R4.1: gives each hand-made team view one INCOMPLETE contract and one task, leaves out app, widget and initial views, and adds nothing the second time', async () => {
    const ycombinatorToken = await generateYCombinatorAdminAccessToken();
    const viewsBefore = await listViews();
    const ycombinatorViewsBefore = await listViews(ycombinatorToken);

    expect(viewsBefore.map(({ viewId }) => viewId)).toEqual(
      expect.arrayContaining(handMadeViews.map(({ id }) => id)),
    );
    expect(
      viewsBefore.filter(({ contractStatus }) => contractStatus !== null),
    ).toEqual([]);

    await backfillCommand.runOnWorkspace(
      buildArgs(SEED_APPLE_WORKSPACE_ID, true),
    );
    expect(await listViews()).toEqual(viewsBefore);
    expect(await findTasks()).toEqual([]);

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const afterFirstRun = await expectOneContractAndTaskPerHandMadeView();

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    expect(await expectOneContractAndTaskPerHandMadeView()).toEqual(
      afterFirstRun,
    );
    expect(await listViews(ycombinatorToken)).toEqual(ycombinatorViewsBefore);
  });

  it('R4.1: writes one contract and one task per view when two runs overlap', async () => {
    const args = buildArgs(SEED_APPLE_WORKSPACE_ID);

    await Promise.all([
      backfillCommand.runOnWorkspace(args),
      backfillCommand.runOnWorkspace(args),
    ]);

    await expectOneContractAndTaskPerHandMadeView();
  });

  it('shows no banner on a view whose contract only the backfill wrote, to any member', async () => {
    const [{ id: viewId }] = handMadeViews;

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    expect(await getContract(viewId)).toMatchObject({ status: 'INCOMPLETE' });

    for (const token of [
      APPLE_JANE_ADMIN_ACCESS_TOKEN,
      APPLE_PHIL_GUEST_ACCESS_TOKEN,
    ]) {
      const { body } = await makeMetadataApiRequest(
        {
          query: gql`
            query ViewContractBanner($viewId: UUID!) {
              viewContractBanner(viewId: $viewId) {
                status
              }
            }
          `,
          variables: { viewId },
        },
        token,
      );

      expect(body.errors).toBeUndefined();
      expect(body.data.viewContractBanner).toBeNull();
    }
  });

  it('does not mention archiving in the task titles when the variable is 0', async () => {
    await createConfigVariable({
      input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS', value: 0 },
    });

    try {
      await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    } finally {
      await deleteConfigVariable({
        input: { key: 'VIEW_CONTRACT_ARCHIVE_AFTER_DAYS' },
      });
    }

    const titles = (await findTasks()).map(({ title }) => title);

    expect(titles).toEqual(
      expect.arrayContaining(
        handMadeViews.map(
          ({ name }) => `${TASK_TITLE_PREFIX_WITHOUT_ARCHIVING} («${name}»)`,
        ),
      ),
    );
    expect(titles.filter((title) => title.includes('archivará'))).toEqual([]);
  });

  it('R4.1: does not come back for a view created after it ran', async () => {
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const lateViewId = await createView({ name: 'after the backfill' });
    const tasks = await findTasks();

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    expect(await getContract(lateViewId)).toBeNull();
    expect(await findTasks()).toEqual(tasks);
  });

  it('R4.1: fills a workspace whose task status has no TODO option', async () => {
    const { fields } = await findManyFieldsMetadata({
      expectToFail: false,
      input: {
        filter: { isActive: { is: true } },
        paging: { first: 1000 },
      },
      gqlFields: 'id name defaultValue options object { nameSingular }',
    });
    const statusField = fields
      .map(({ node }: { node: Record<string, any> }) => node)
      .find(
        ({ name, object }: Record<string, any>) =>
          name === 'status' && object.nameSingular === 'task',
      );

    jestExpectToBeDefined(statusField);

    const updateStatusField = async (update: object) => {
      const { errors } = await updateOneFieldMetadata({
        expectToFail: false,
        input: { idToUpdate: statusField.id, updatePayload: update },
        gqlFields: 'id',
      });

      expect(errors).toBeUndefined();
    };

    try {
      await updateStatusField({
        defaultValue: "'PENDING'",
        options: statusField.options.map((option: { value: string }) =>
          option.value === 'TODO' ? { ...option, value: 'PENDING' } : option,
        ),
      });
      await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

      await expectOneContractAndTaskPerHandMadeView('PENDING');
    } finally {
      await updateStatusField({
        defaultValue: statusField.defaultValue,
        options: statusField.options,
      });
    }
  });

  it('R4.1: leaves out the views of a deactivated object', async () => {
    const { objects } = await findManyObjectMetadata({
      expectToFail: false,
      input: { filter: {}, paging: { first: 1000 } },
      gqlFields: 'id nameSingular',
    });
    const noteObject = objects.find(
      ({ nameSingular }) => nameSingular === 'note',
    );

    jestExpectToBeDefined(noteObject);

    const viewId = await createView({
      name: 'of a deactivated object',
      viewObjectMetadataId: noteObject.id,
    });
    const setNoteIsActive = async (isActive: boolean) => {
      const { errors } = await updateOneObjectMetadata({
        expectToFail: false,
        input: { idToUpdate: noteObject.id, updatePayload: { isActive } },
        gqlFields: 'id isActive',
      });

      expect(errors).toBeUndefined();
    };

    await setNoteIsActive(false);

    try {
      await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    } finally {
      await setNoteIsActive(true);
    }

    const { tasks } = await expectOneContractAndTaskPerHandMadeView();

    expect(await getContract(viewId)).toBeNull();
    expect(
      tasks.filter(({ title }) => title.includes('of a deactivated object')),
    ).toEqual([]);
  });

  it('down() sends the tasks the backfill created to the trash and no other, so a rerun leaves one per view', async () => {
    const ownTaskTitle = `${TASK_TITLE_PREFIX} (${PREFIX} written by a person)`;
    const ownTaskId = await createTask(ownTaskTitle);

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const tasksOfFirstRun = await findTasks();

    expect(tasksOfFirstRun.length).toBeGreaterThan(handMadeViews.length);

    await runDown();
    expect((await findTasks()).map(({ id }) => id)).toEqual([ownTaskId]);
    // Earlier tests leave their own backfill tasks in the trash too
    const trashedTaskIds = await findTrashedTaskIds();

    expect(trashedTaskIds).toEqual(
      expect.arrayContaining(
        tasksOfFirstRun.map(({ id }) => id).filter((id) => id !== ownTaskId),
      ),
    );
    expect(trashedTaskIds).not.toContain(ownTaskId);

    await createTable(SEED_APPLE_WORKSPACE_ID);
    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

    const getSortedTitles = (tasks: TaskRecord[]) =>
      tasks.map(({ title }) => title).sort();

    expect(getSortedTitles(await findTasks())).toEqual(
      getSortedTitles(tasksOfFirstRun),
    );
  });

  it('emits no database event for the tasks it creates', async () => {
    const emitSpy = jest.spyOn(
      getAppProviderByClassName<WorkspaceEventEmitter>('WorkspaceEventEmitter'),
      'emitDatabaseBatchEvent',
    );
    const countTaskEvents = () =>
      emitSpy.mock.calls.filter(
        ([event]) => event?.objectMetadataNameSingular === 'task',
      ).length;

    try {
      await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));

      expect((await findTasks()).length).toBeGreaterThan(0);
      expect(emitSpy).not.toHaveBeenCalled();

      // The spy does see the events of a task created the usual way
      await createTask(`${TASK_TITLE_PREFIX} (${PREFIX} control)`);
      expect(countTaskEvents()).toBeGreaterThan(0);
    } finally {
      emitSpy.mockRestore();
    }
  });

  it('fails and writes nothing, not even the marker, when one task cannot be created', async () => {
    const taskTable = `"${getWorkspaceSchemaName(SEED_APPLE_WORKSPACE_ID)}"."task"`;
    const [, , { name: rejectedViewName }] = handMadeViews;

    await query(
      `ALTER TABLE ${taskTable} ADD CONSTRAINT "reject_one_task" CHECK ("title" NOT LIKE '%${rejectedViewName}%')`,
    );

    try {
      await expect(
        backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID)),
        // The rejected insert itself, not a later query of the aborted transaction
      ).rejects.toMatchObject({ code: POSTGRESQL_ERROR_CODES.CHECK_VIOLATION });
    } finally {
      await query(`ALTER TABLE ${taskTable} DROP CONSTRAINT "reject_one_task"`);
    }

    expect(await findTasks()).toEqual([]);
    expect(await findMarkers()).toEqual([]);
    expect(
      (await listViews()).filter(
        ({ contractStatus }) => contractStatus !== null,
      ),
    ).toEqual([]);

    await backfillCommand.runOnWorkspace(buildArgs(SEED_APPLE_WORKSPACE_ID));
    await expectOneContractAndTaskPerHandMadeView();
    expect(await findMarkers()).toHaveLength(1);
  });
});
