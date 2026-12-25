import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import {
  activateCoreWorkflowVersion,
  coreWorkflowGraphqlRequest,
  createCoreWorkflow,
  createCoreWorkflowVersionStep,
  deleteCoreWorkflows,
  updateCoreWorkflowVersionTrigger,
} from 'test/integration/graphql/suites/workflow/utils/core-workflow.util';
import { destroyManyOperationFactory } from 'test/integration/graphql/utils/destroy-many-operation-factory.util';
import { findManyOperationFactory } from 'test/integration/graphql/utils/find-many-operation-factory.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { createOneView } from 'test/integration/metadata/suites/view/utils/create-one-view.util';
import { destroyOneView } from 'test/integration/metadata/suites/view/utils/destroy-one-view.util';
import { updateOneView } from 'test/integration/metadata/suites/view/utils/update-one-view.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { APP_LOCALES, SOURCE_LOCALE } from 'twenty-shared/translations';
import {
  ViewType,
  ViewVisibility,
  WorkflowVisibility,
} from 'twenty-shared/types';

import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

const PREFIX = `Contract form ${randomUUID().slice(0, 8)}`;
const UNCOVERED_EVENT = 'proposal sent';
const UNCOVERED_EVENTS = [
  { eventName: UNCOVERED_EVENT, fieldNames: ['stage'] },
];
const TASK_FILTER = { title: { like: `%${PREFIX}%` } };

const VIEW_CONTRACTS_QUERY = gql`
  query ViewContracts(
    $status: ViewContractStatusFilter
    $objectMetadataId: UUID
  ) {
    viewContracts(status: $status, objectMetadataId: $objectMetadataId) {
      view {
        id
        name
        objectMetadataId
      }
      contract {
        status
        ownerWorkspaceMemberId
        lastDataChangeAt
        lastReviewedAt
      }
    }
  }
`;

const VIEW_CONTRACT_QUERY = gql`
  query ViewContract($viewId: UUID!) {
    viewContract(viewId: $viewId) {
      status
      purpose
      events {
        eventName
        fieldNames
      }
    }
  }
`;

const RESPONSIBLE_OPTIONS_QUERY = gql`
  query ViewContractResponsibleOptions {
    viewContractResponsibleOptions {
      type
      id
      name
      hasActiveTrigger
      isSelectable
    }
  }
`;

const MISSING_TRIGGERS_QUERY = gql`
  query ViewContractMissingTriggers($events: [ViewContractEventInput!]!) {
    viewContractMissingTriggers(events: $events)
  }
`;

const SET_VIEW_CONTRACT_MUTATION = gql`
  mutation SetViewContract(
    $viewId: UUID!
    $contract: ViewContractInput!
    $shouldPublish: Boolean
  ) {
    setViewContract(
      viewId: $viewId
      contract: $contract
      shouldPublish: $shouldPublish
    ) {
      contract {
        status
        ownerWorkspaceMemberId
      }
      missingTriggers
    }
  }
`;

const VIEW_CONTRACT_BANNER_QUERY = gql`
  query ViewContractBanner($viewId: UUID!) {
    viewContractBanner(viewId: $viewId) {
      status
      daysWithoutDataChanges
      missingEventNames
      ownerName
      isOwnedByCurrentMember
      statusKey
    }
  }
`;

type ListedContract = {
  view: { id: string; name: string; objectMetadataId: string };
  contract: { status: string; ownerWorkspaceMemberId: string } | null;
};

const listContracts = async (
  variables: Record<string, unknown> = {},
  token?: string,
): Promise<ListedContract[]> => {
  const response = await makeMetadataApiRequest(
    { query: VIEW_CONTRACTS_QUERY, variables },
    token,
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.viewContracts;
};

const listContractsOfThisSuite = async (variables?: Record<string, unknown>) =>
  (await listContracts(variables)).filter(({ view }) =>
    view.name.startsWith(PREFIX),
  );

const setContract = async (
  variables: {
    viewId: string;
    contract: Record<string, unknown>;
    shouldPublish?: boolean;
  },
  token?: string,
  locale: keyof typeof APP_LOCALES = SOURCE_LOCALE,
) =>
  (
    await makeMetadataApiRequest(
      { query: SET_VIEW_CONTRACT_MUTATION, variables },
      token,
    ).set('x-locale', locale)
  ).body;

const readBanner = async (viewId: string, token: string) => {
  const { body } = await makeMetadataApiRequest(
    { query: VIEW_CONTRACT_BANNER_QUERY, variables: { viewId } },
    token,
  );

  expect(body.errors).toBeUndefined();

  return body.data.viewContractBanner;
};

const makeStale = (viewId: string, ownerWorkspaceMemberId: string) =>
  global.testDataSource.query(
    `UPDATE core."viewContract"
     SET "status" = 'STALE', "statusChangedAt" = now(),
       "lastDataChangeAt" = now() - interval '9 days 1 minute',
       "ownerWorkspaceMemberId" = $2
     WHERE "viewId" = $1`,
    [viewId, ownerWorkspaceMemberId],
  );

const makeWorkflowPrivate = (coreWorkflowId: string) =>
  coreWorkflowGraphqlRequest({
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

const previewMissingTriggers = async (events: object[], token: string) => {
  const { body } = await makeMetadataApiRequest(
    { query: MISSING_TRIGGERS_QUERY, variables: { events } },
    token,
  );

  expect(body.errors).toBeUndefined();

  return body.data.viewContractMissingTriggers;
};

const findVisibility = async (viewId: string) => {
  const response = await makeMetadataApiRequest({
    query: gql`
      query GetView($id: String!) {
        getView(id: $id) {
          visibility
        }
      }
    `,
    variables: { id: viewId },
  });

  return response.body.data.getView.visibility;
};

const findTasks = async (): Promise<
  { title: string; assigneeId: string }[]
> => {
  const response = await makeGraphqlApiRequest(
    findManyOperationFactory({
      objectMetadataSingularName: 'task',
      objectMetadataPluralName: 'tasks',
      gqlFields: 'title assigneeId',
      filter: TASK_FILTER,
    }),
  );

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: { title: string; assigneeId: string } }) => node,
  );
};

describe('View contract through GraphQL (integration)', () => {
  const createdViewIds: string[] = [];
  const objectMetadataIdByName: Record<string, string> = {};
  let ycombinatorToken: string;

  const createPersonalView = async (
    name: string,
    objectNameSingular = 'opportunity',
  ) => {
    const { data } = await createOneView({
      input: {
        name: `${PREFIX} ${name}`,
        icon: 'IconList',
        objectMetadataId: objectMetadataIdByName[objectNameSingular],
        visibility: ViewVisibility.UNLISTED,
      },
      expectToFail: false,
    });

    createdViewIds.push(data.createView.id);

    return data.createView.id;
  };

  const createTeamView = async (
    name: string,
    contract: Record<string, unknown>,
    objectNameSingular?: string,
  ) => {
    const viewId = await createPersonalView(name, objectNameSingular);
    const { errors } = await setContract({
      viewId,
      contract,
      shouldPublish: true,
    });

    expect(errors).toBeUndefined();

    return viewId;
  };

  beforeAll(async () => {
    ycombinatorToken = await generateYCombinatorAdminAccessToken();

    const response = await makeMetadataApiRequest({
      query: gql`
        query Objects {
          objects(paging: { first: 1000 }) {
            edges {
              node {
                id
                nameSingular
              }
            }
          }
        }
      `,
    });

    for (const { node } of response.body.data.objects.edges) {
      objectMetadataIdByName[node.nameSingular] = node.id;
    }
  });

  afterAll(async () => {
    for (const viewId of createdViewIds) {
      await destroyOneView({ viewId, expectToFail: false });
    }

    await makeGraphqlApiRequest(
      destroyManyOperationFactory({
        objectMetadataSingularName: 'task',
        objectMetadataPluralName: 'tasks',
        gqlFields: 'id',
        filter: TASK_FILTER,
      }),
    );
  });

  it('R2.1: filters by status and object, and only inside the workspace', async () => {
    const validViewId = await createTeamView('valid', buildViewContract());
    const incompleteViewId = await createTeamView(
      'incomplete',
      buildViewContract({ events: UNCOVERED_EVENTS }),
    );
    const personViewId = await createTeamView(
      'of people',
      buildViewContract({ objectNameSingular: 'person' }),
      'person',
    );

    const toIds = (views: ListedContract[]) =>
      views.map(({ view }) => view.id).sort();

    expect(toIds(await listContractsOfThisSuite())).toEqual(
      [validViewId, incompleteViewId, personViewId].sort(),
    );
    expect(await listContractsOfThisSuite({ status: 'INCOMPLETE' })).toEqual([
      {
        view: {
          id: incompleteViewId,
          name: `${PREFIX} incomplete`,
          objectMetadataId: objectMetadataIdByName.opportunity,
        },
        contract: {
          status: 'INCOMPLETE',
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
          lastDataChangeAt: null,
          lastReviewedAt: expect.any(String),
        },
      },
    ]);
    expect(
      toIds(
        await listContractsOfThisSuite({
          objectMetadataId: objectMetadataIdByName.person,
        }),
      ),
    ).toEqual([personViewId]);

    const viewsWithoutContract = await listContracts({ status: 'NONE' });

    expect(viewsWithoutContract.length).toBeGreaterThan(0);
    expect(
      viewsWithoutContract.every(({ contract }) => contract === null),
    ).toBe(true);

    const foreignViewIds = toIds(await listContracts({}, ycombinatorToken));

    expect(foreignViewIds.length).toBeGreaterThan(0);

    for (const viewId of [validViewId, incompleteViewId, personViewId]) {
      expect(foreignViewIds).not.toContain(viewId);
    }

    const foreignRead = await makeMetadataApiRequest(
      { query: VIEW_CONTRACT_QUERY, variables: { viewId: validViewId } },
      ycombinatorToken,
    );

    expect(foreignRead.body.errors[0].extensions.code).toBe('NOT_FOUND');

    const foreignWrite = await setContract(
      { viewId: validViewId, contract: buildViewContract({ purpose: 'Mine' }) },
      ycombinatorToken,
    );

    expect(foreignWrite.errors[0].extensions.code).toBe('NOT_FOUND');

    const ownRead = await makeMetadataApiRequest({
      query: VIEW_CONTRACT_QUERY,
      variables: { viewId: validViewId },
    });

    expect(ownRead.body.data.viewContract.purpose).toBe(
      buildViewContract().purpose,
    );
  });

  it.each([
    { query: VIEW_CONTRACTS_QUERY, variables: {} },
    { query: VIEW_CONTRACT_QUERY, variables: { viewId: randomUUID() } },
    { query: RESPONSIBLE_OPTIONS_QUERY, variables: {} },
    { query: MISSING_TRIGGERS_QUERY, variables: { events: [] } },
    {
      query: SET_VIEW_CONTRACT_MUTATION,
      variables: { viewId: randomUUID(), contract: buildViewContract() },
    },
  ])(
    'refuses a member without the VIEWS permission (%#)',
    async (operation) => {
      const { body } = await makeMetadataApiRequest(
        operation,
        APPLE_PHIL_GUEST_ACCESS_TOKEN,
      );

      expect(body.errors[0].extensions.code).toBe('FORBIDDEN');
    },
  );

  it('shows the banner of a stale team view to a member without the VIEWS permission', async () => {
    const viewId = await createTeamView('banner stale', buildViewContract());

    expect(await readBanner(viewId, APPLE_PHIL_GUEST_ACCESS_TOKEN)).toBeNull();

    await makeStale(viewId, WORKSPACE_MEMBER_DATA_SEED_IDS.TIM);

    const banner = await readBanner(viewId, APPLE_PHIL_GUEST_ACCESS_TOKEN);

    expect(banner).toEqual({
      status: 'STALE',
      daysWithoutDataChanges: 9,
      missingEventNames: [],
      ownerName: 'Tim Apple',
      isOwnedByCurrentMember: false,
      statusKey: expect.any(String),
    });
    expect(await readBanner(viewId, ycombinatorToken)).toBeNull();

    await makeStale(viewId, WORKSPACE_MEMBER_DATA_SEED_IDS.PHIL);

    const ownedBanner = await readBanner(viewId, APPLE_PHIL_GUEST_ACCESS_TOKEN);

    expect(ownedBanner.isOwnedByCurrentMember).toBe(true);
    expect(ownedBanner.statusKey).not.toBe(banner.statusKey);

    const contractRead = await makeMetadataApiRequest(
      { query: VIEW_CONTRACT_QUERY, variables: { viewId } },
      APPLE_PHIL_GUEST_ACCESS_TOKEN,
    );

    expect(contractRead.body.errors[0].extensions.code).toBe('FORBIDDEN');

    await updateOneView({
      viewId,
      input: { id: viewId, visibility: ViewVisibility.UNLISTED },
      expectToFail: false,
    });

    expect(await readBanner(viewId, APPLE_PHIL_GUEST_ACCESS_TOKEN)).toBeNull();
  });

  it('names the missing events in the banner of an incomplete view', async () => {
    const viewId = await createTeamView(
      'banner incomplete',
      buildViewContract({ events: UNCOVERED_EVENTS }),
    );

    expect(
      await readBanner(viewId, APPLE_PHIL_GUEST_ACCESS_TOKEN),
    ).toMatchObject({
      status: 'INCOMPLETE',
      missingEventNames: [UNCOVERED_EVENT],
      ownerName: 'Tim Apple',
    });
  });

  it('refuses the banner to an API key', async () => {
    const { body } = await makeMetadataApiRequest(
      {
        query: VIEW_CONTRACT_BANNER_QUERY,
        variables: { viewId: randomUUID() },
      },
      API_KEY_ACCESS_TOKEN,
    );

    expect(body.errors[0].extensions.code).toBe('FORBIDDEN');
  });

  it('offers agents, skills and workflows, and says which have an active trigger', async () => {
    const { body } = await makeMetadataApiRequest({
      query: RESPONSIBLE_OPTIONS_QUERY,
    });

    expect(body.errors).toBeUndefined();
    expect(body.data.viewContractResponsibleOptions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'WORKFLOW',
          name: 'Create company when adding a new person',
          hasActiveTrigger: true,
        }),
        expect.objectContaining({
          type: 'WORKFLOW',
          name: 'Quick Lead',
          hasActiveTrigger: false,
        }),
        expect.objectContaining({
          type: 'SKILL',
          name: 'view-building',
          isSelectable: true,
        }),
      ]),
    );
  });

  it('offers a private workflow to its creator only, even before its cache is refreshed', async () => {
    const name = `${PREFIX} private workflow ${randomUUID()}`;
    const { coreWorkflowId } = await createCoreWorkflow({ name });
    const offeredNames = async (token: string) => {
      const { body } = await makeMetadataApiRequest(
        { query: RESPONSIBLE_OPTIONS_QUERY },
        token,
      );

      expect(body.errors).toBeUndefined();

      return body.data.viewContractResponsibleOptions.map(
        (option: { name: string }) => option.name,
      );
    };

    try {
      expect(await offeredNames(API_KEY_ACCESS_TOKEN)).toContain(name);

      await makeWorkflowPrivate(coreWorkflowId);

      expect(await offeredNames(APPLE_JANE_ADMIN_ACCESS_TOKEN)).toContain(name);
      expect(await offeredNames(API_KEY_ACCESS_TOKEN)).not.toContain(name);
    } finally {
      await deleteCoreWorkflows({ coreWorkflowIds: [coreWorkflowId] });
    }
  });

  it.each(
    [
      {
        place: 'the contract',
        buildOverrides: (reference: string) => ({
          responsible: { type: 'WORKFLOW', reference },
        }),
      },
      {
        place: 'an event',
        buildOverrides: (reference: string) => ({
          events: [
            {
              eventName: UNCOVERED_EVENT,
              fieldNames: ['stage'],
              responsible: { type: 'WORKFLOW', reference },
            },
          ],
        }),
      },
    ].flatMap((placeCase) =>
      (['id', 'name'] as const).map((storedAs) => ({ ...placeCase, storedAs })),
    ),
  )(
    'lets whoever cannot see the saved responsible of $place, stored by $storedAs, change the rest, but not name another private one',
    async ({ place, buildOverrides, storedAs }) => {
      const otherName = `${PREFIX} other private ${randomUUID()}`;
      const savedName = `${PREFIX} saved private ${randomUUID()}`;
      const saved = await createCoreWorkflow({ name: savedName });
      const savedReference =
        storedAs === 'id' ? saved.coreWorkflowId : savedName;
      const workflowIdsToDelete = [saved.coreWorkflowId, other.coreWorkflowId];
      const other = await createCoreWorkflow({ name: otherName });

      try {
        await makeWorkflowPrivate(saved.coreWorkflowId);
        await makeWorkflowPrivate(other.coreWorkflowId);

        const viewId = await createTeamView(
          `private responsible of ${place} by ${storedAs}`,
          buildViewContract(buildOverrides(savedReference)),
        );
        const saveAsApiKey = (reference: string, expiresOn: string) =>
          setContract(
            {
              viewId,
              contract: buildViewContract({
                ...buildOverrides(reference),
                expiresOn,
              }),
            },
            API_KEY_ACCESS_TOKEN,
          );

        expect(
          (await saveAsApiKey(savedReference, '2099-01-01')).errors,
        ).toBeUndefined();

        for (const reference of [otherName, other.coreWorkflowId]) {
          const missingReference = randomUUID();
          const refused = await saveAsApiKey(reference, '2099-01-02');
          const missing = await saveAsApiKey(missingReference, '2099-01-02');

          expect(refused.errors[0].message).toContain('does not exist');
          expect(JSON.stringify(refused)).toBe(
            JSON.stringify(missing).split(missingReference).join(reference),
          );
        }

        const [{ expiresOn }] = await global.testDataSource.query(
          `SELECT "expiresOn"::text FROM core."viewContract" WHERE "viewId" = $1`,
          [viewId],
        );

        expect(expiresOn).toBe('2099-01-01');

        if (storedAs === 'name') {
          const whilePrivate = await saveAsApiKey(savedReference, '2099-01-03');

          await deleteCoreWorkflows({
            coreWorkflowIds: workflowIdsToDelete.splice(0, 1),
          });

          const afterDeletion = await saveAsApiKey(
            savedReference,
            '2099-01-03',
          );

          expect(whilePrivate.errors).toBeUndefined();
          expect(JSON.stringify(afterDeletion)).toBe(
            JSON.stringify(whilePrivate),
          );
        }
      } finally {
        await deleteCoreWorkflows({ coreWorkflowIds: workflowIdsToDelete });
      }
    },
  );

  it.each([
    {
      triggerType: 'CRON',
      settings: { type: 'CUSTOM', pattern: '0 0 1 1 *', outputSchema: {} },
    },
    {
      triggerType: 'DATABASE_EVENT',
      settings: { eventName: 'opportunity.deleted', outputSchema: {} },
    },
  ])(
    'previews a private workflow with an active $triggerType trigger as a missing one, except for its creator',
    async ({ triggerType, settings }) => {
      const name = `${PREFIX} previewed ${randomUUID()}`;
      const { coreWorkflowId, coreWorkflowVersionId } =
        await createCoreWorkflow({ name });
      const buildEvents = (reference: string) =>
        ['opportunity.deleted', 'opportunity.created', UNCOVERED_EVENT].map(
          (eventName) => ({
            eventName,
            fieldNames: ['stage'],
            responsible: { type: 'WORKFLOW', reference },
          }),
        );

      try {
        await updateCoreWorkflowVersionTrigger({
          coreWorkflowVersionId,
          trigger: {
            name: triggerType,
            type: triggerType,
            settings,
            nextStepIds: [],
            position: { x: 0, y: 0 },
          },
        });
        await createCoreWorkflowVersionStep({
          coreWorkflowVersionId,
          stepType: 'FIND_RECORDS',
        });
        await activateCoreWorkflowVersion({ coreWorkflowVersionId });
        await makeWorkflowPrivate(coreWorkflowId);

        const missingAnswer = await previewMissingTriggers(
          buildEvents(randomUUID()),
          API_KEY_ACCESS_TOKEN,
        );

        for (const reference of [name, coreWorkflowId]) {
          const events = buildEvents(reference);

          expect(
            await previewMissingTriggers(events, API_KEY_ACCESS_TOKEN),
          ).toEqual(missingAnswer);
          expect(
            await previewMissingTriggers(
              triggerType === 'CRON' ? events : events.slice(0, 1),
              APPLE_JANE_ADMIN_ACCESS_TOKEN,
            ),
          ).toEqual([]);
        }
      } finally {
        await deleteCoreWorkflows({ coreWorkflowIds: [coreWorkflowId] });
      }
    },
  );

  it('R3.1: says a trigger is missing before saving, then shares the view with an incomplete contract and a task', async () => {
    const viewId = await createPersonalView('missing trigger');
    const preview = await makeMetadataApiRequest({
      query: MISSING_TRIGGERS_QUERY,
      variables: { events: UNCOVERED_EVENTS },
    });

    expect(preview.body.data.viewContractMissingTriggers).toEqual([
      UNCOVERED_EVENT,
    ]);
    expect(await findVisibility(viewId)).toBe('UNLISTED');

    const { data, errors } = await setContract({
      viewId,
      contract: buildViewContract({ events: UNCOVERED_EVENTS }),
      shouldPublish: true,
    });

    expect(errors).toBeUndefined();
    expect(data.setViewContract).toEqual({
      contract: {
        status: 'INCOMPLETE',
        ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
      },
      missingTriggers: [UNCOVERED_EVENT],
    });
    expect(await findVisibility(viewId)).toBe('WORKSPACE');
    expect(
      (await findTasks()).filter(({ title }) =>
        title.includes(`${PREFIX} missing trigger`),
      ),
    ).toEqual([
      {
        title: expect.stringContaining(UNCOVERED_EVENT),
        assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
      },
    ]);
  });

  it.each([
    { contract: {}, subCode: 'VIEW_CONTRACT_REQUIRED' },
    {
      contract: buildViewContract({ ownerWorkspaceMemberId: randomUUID() }),
      subCode: undefined,
    },
    {
      contract: buildViewContract({ expiresOn: 'soon' }),
      subCode: undefined,
    },
  ])(
    'keeps the view personal when the contract is refused (%#)',
    async ({ contract, subCode }) => {
      const viewId = await createPersonalView('refused');
      const { errors } = await setContract({
        viewId,
        contract,
        shouldPublish: true,
      });

      expect(errors[0].extensions.code).toBe('BAD_USER_INPUT');

      if (subCode) {
        expect(errors[0].extensions.subCode).toBe(subCode);
      }

      expect(await findVisibility(viewId)).toBe('UNLISTED');
    },
  );

  it('refuses a contract on a personal view that is not being shared', async () => {
    const viewId = await createPersonalView('kept personal');
    const { errors } = await setContract({
      viewId,
      contract: buildViewContract(),
    });

    expect(errors[0].extensions.code).toBe('BAD_USER_INPUT');
    expect(await findVisibility(viewId)).toBe('UNLISTED');
  });

  it('R4.1: refuses to share a view without a contract and leaves it personal', async () => {
    const viewId = await createPersonalView('without contract');
    const { errors } = await updateOneView({
      viewId,
      input: { id: viewId, visibility: ViewVisibility.WORKSPACE },
      expectToFail: true,
    });

    expect(errors[0].extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      subCode: 'VIEW_CONTRACT_REQUIRED',
    });
    expect(await findVisibility(viewId)).toBe('UNLISTED');
  });

  it('edits a team view that has no contract and leaves it without one', async () => {
    const teamView = (await listContracts({ status: 'NONE' })).find(
      ({ view }) => view.name === 'All Companies',
    )?.view;

    jestExpectToBeDefined(teamView);

    for (const name of [`${PREFIX} renamed`, teamView.name]) {
      const { data } = await updateOneView({
        viewId: teamView.id,
        input: { id: teamView.id, name },
        gqlFields: 'name visibility',
        expectToFail: false,
      });

      expect(data.updateView).toMatchObject({ name, visibility: 'WORKSPACE' });
    }

    const { body } = await makeMetadataApiRequest({
      query: VIEW_CONTRACT_QUERY,
      variables: { viewId: teamView.id },
    });

    expect(body.data.viewContract).toBeNull();
  });

  it('makes the member who shares a view the owner when the contract names none', async () => {
    const viewId = await createPersonalView('owner by default');
    const { data, errors } = await setContract({
      viewId,
      contract: buildViewContract({ ownerWorkspaceMemberId: undefined }),
      shouldPublish: true,
    });

    expect(errors).toBeUndefined();
    expect(data.setViewContract.contract).toEqual({
      status: 'VALID',
      ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
    });

    const apiKeyAnswer = await setContract(
      {
        viewId,
        contract: buildViewContract({ ownerWorkspaceMemberId: undefined }),
      },
      API_KEY_ACCESS_TOKEN,
    );

    expect(apiKeyAnswer.errors[0]).toMatchObject({
      message: expect.stringMatching(/Missing: ownerWorkspaceMemberId$/),
      extensions: { subCode: 'VIEW_CONTRACT_REQUIRED' },
    });
  });

  it.each([
    {
      contract: {},
      expected:
        'Una vista de equipo necesita un contrato que diga quién la mantiene al día.',
    },
    {
      contract: buildViewContract({ expiresOn: 'soon' }),
      expected: 'La fecha de caducidad no es válida.',
    },
    {
      contract: buildViewContract({ expiresOn: '2020-01-01' }),
      expected:
        'La fecha de caducidad del contrato ya ha pasado. Elige una posterior o quítala.',
    },
    {
      contract: buildViewContract({
        fieldSources: [{ fieldName: 'nope', source: 'MANUAL' }],
      }),
      expected: 'El campo «nope» no existe en el objeto de la vista.',
    },
    {
      contract: buildViewContract({
        responsible: { type: 'AGENT', reference: randomUUID() },
      }),
      expected:
        'El agente, la habilidad o el flujo de trabajo que mantiene la vista al día no existe o es privado. Elige otro.',
    },
    {
      contract: buildViewContract({
        events: [
          {
            ...UNCOVERED_EVENTS[0],
            responsible: { type: 'WORKFLOW', reference: randomUUID() },
          },
        ],
      }),
      expected:
        'El agente o el flujo de trabajo que reacciona a «proposal sent» no existe o es privado. Elige otro.',
    },
  ])(
    'says in Spanish what was refused: $expected',
    async ({ contract, expected }) => {
      const viewId = await createTeamView(
        'refused in Spanish',
        buildViewContract(),
      );
      // The locale of a member comes from their profile. An API key has none,
      // so the header decides
      const { errors } = await setContract(
        { viewId, contract },
        API_KEY_ACCESS_TOKEN,
        'es-ES',
      );

      expect(errors[0].extensions.userFriendlyMessage).toBe(expected);
    },
  );

  it('still creates the view behind a dashboard table widget', async () => {
    const { data } = await createOneView({
      input: {
        name: `${PREFIX} widget`,
        icon: 'IconList',
        objectMetadataId: objectMetadataIdByName.opportunity,
        type: ViewType.TABLE_WIDGET,
        visibility: ViewVisibility.WORKSPACE,
      },
      expectToFail: false,
    });

    createdViewIds.push(data.createView.id);
    expect(await findVisibility(data.createView.id)).toBe('WORKSPACE');
  });
});
