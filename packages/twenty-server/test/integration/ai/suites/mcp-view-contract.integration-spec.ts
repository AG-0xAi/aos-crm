import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { buildViewContract } from 'test/integration/ai/utils/build-view-contract.util';
import { executeToolThroughMcp } from 'test/integration/ai/utils/execute-tool-through-mcp.util';
import { makeGraphqlApiRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { makeRestApiRequest } from 'test/integration/rest/utils/make-rest-api-request.util';
import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';
import { createOneFieldMetadata } from 'test/integration/metadata/suites/field-metadata/utils/create-one-field-metadata.util';
import { createOneObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/create-one-object-metadata.util';
import { deleteOneObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/delete-one-object-metadata.util';
import { updateOneObjectMetadata } from 'test/integration/metadata/suites/object-metadata/utils/update-one-object-metadata.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { FieldMetadataType } from 'twenty-shared/types';

import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

const PREFIX = `View contract ${randomUUID().slice(0, 8)}`;
// A member is the default owner, an API key has to name one
const MEMBER_ITEMS = 'purpose, universe, fieldSources, events, responsible';
const ALL_ITEMS = `${MEMBER_ITEMS}, ownerWorkspaceMemberId`;
const REQUIRED_MESSAGE =
  'A team view (visibility WORKSPACE) needs a contract. Missing:';
const REQUIRED_ERROR = `VIEW_CONTRACT_REQUIRED: ${REQUIRED_MESSAGE} ${ALL_ITEMS}`;
const MEMBER_REQUIRED_ERROR = `VIEW_CONTRACT_REQUIRED: ${REQUIRED_MESSAGE} ${MEMBER_ITEMS}`;

type SavedView = {
  id: string;
  objectMetadataId: string;
  visibility: string;
  contract: { status: string } | null;
};

type EventView = {
  viewId: string;
  viewName: string;
  ownerWorkspaceMemberId: string;
  fieldNames: string[];
};

const createdViews: { id: string; token?: string }[] = [];

const run = async <TResult>(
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
  jestExpectToBeDefined(output.result);

  return output.result;
};

const runFailing = async (
  toolName: string,
  toolArguments: Record<string, unknown>,
  token?: string,
) => {
  const output = await executeToolThroughMcp({
    toolName,
    toolArguments,
    token,
  });

  expect(output.success).toBe(false);

  return output.error;
};

const createView = async (
  name: string,
  viewArguments: Record<string, unknown>,
  token?: string,
) => {
  const view = await run<SavedView>(
    'upsert_complete_view',
    {
      objectNameSingular: 'opportunity',
      name: `${PREFIX} ${name}`,
      ...viewArguments,
    },
    token,
  );

  createdViews.push({ id: view.id, token });

  return view;
};

const countViewsNamed = async (name: string) => {
  const [{ count }] = await global.testDataSource.query(
    `SELECT count(*)::int AS "count" FROM core."view" WHERE "name" = $1`,
    [name],
  );

  return count;
};

const findTasksNaming = async (text: string) => {
  const response = await makeGraphqlApiRequest({
    query: gql`
      query FindTasks($filter: TaskFilterInput) {
        tasks(filter: $filter) {
          edges {
            node {
              id
              title
              status
              assigneeId
            }
          }
        }
      }
    `,
    variables: { filter: { title: { like: `%${text}%` } } },
  });

  expect(response.body.errors).toBeUndefined();

  return response.body.data.tasks.edges.map(
    ({ node }: { node: Record<string, string> }) => node,
  );
};

// "All Companies" as the seed creates it: a team view without a contract that
// belongs to the workspace, so no exemption covers it
const findAllCompaniesView = async (): Promise<{
  id: string;
  name: string;
}> => {
  const { views } = await run<{ views: { id: string; name: string }[] }>(
    'get_views',
    { objectNameSingular: 'company' },
  );
  const view = views.find(({ name }) => name === 'All Companies');

  jestExpectToBeDefined(view);

  return view;
};

describe('View contract (integration)', () => {
  let ycombinatorToken: string;
  let agentId: string;

  beforeAll(async () => {
    ycombinatorToken = await generateYCombinatorAdminAccessToken();
    agentId = (
      await run<{ id: string }>('create_agent', {
        label: `${PREFIX} agent`,
        prompt: 'Keep the opportunities up to date.',
        triggers: [
          {
            type: 'DATABASE_EVENT',
            instructions: 'Update the view.',
            settings: { eventName: 'opportunity.updated' },
          },
        ],
      })
    ).id;
  });

  afterAll(async () => {
    for (const { id, token } of createdViews) {
      await executeToolThroughMcp({
        toolName: 'delete_view',
        toolArguments: { id },
        token,
      });
    }

    await executeToolThroughMcp({
      toolName: 'delete_agent',
      toolArguments: { id: agentId },
    });

    const tasks = await findTasksNaming(PREFIX);

    for (const { id } of tasks) {
      await makeGraphqlApiRequest({
        query: gql`
          mutation DestroyTask($id: UUID!) {
            destroyTask(id: $id) {
              id
            }
          }
        `,
        variables: { id },
      });
    }
  });

  describe('R2.1: a team view needs a contract', () => {
    it('should leave the view as it was when upsert_complete_view publishes it without a contract', async () => {
      const token = APPLE_JANE_ADMIN_ACCESS_TOKEN;
      const { id } = await createView(
        'unpublished',
        { visibility: 'UNLISTED' },
        token,
      );
      const before = await run<SavedView>('get_view', { id }, token);

      expect(before).toMatchObject({ visibility: 'UNLISTED', contract: null });

      for (const toolName of ['upsert_complete_view', 'update_view']) {
        expect(
          await runFailing(
            toolName,
            { id, name: 'Renamed', visibility: 'WORKSPACE' },
            token,
          ),
        ).toBe(MEMBER_REQUIRED_ERROR);
      }

      expect(await run('get_view', { id }, token)).toEqual(before);
    });

    it.each(['create_view', 'upsert_complete_view'])(
      'should create nothing with %s without a contract',
      async (toolName) => {
        const name = `${PREFIX} refused by ${toolName}`;

        expect(
          await runFailing(toolName, {
            name,
            objectNameSingular: 'opportunity',
          }),
        ).toBe(REQUIRED_ERROR);
        expect(await countViewsNamed(name)).toBe(0);
      },
    );

    it('should list only the items a partial contract lacks', async () => {
      const { purpose, ownerWorkspaceMemberId, ...partialContract } =
        buildViewContract();

      expect(
        await runFailing('create_view', {
          name: `${PREFIX} partial`,
          objectNameSingular: 'opportunity',
          contract: partialContract,
        }),
      ).toContain('Missing: purpose, ownerWorkspaceMemberId');
      expect(purpose).toBeDefined();
      expect(ownerWorkspaceMemberId).toBeDefined();
    });

    it.each([
      {
        overrides: { fieldSources: [{ fieldName: 'nope', source: 'MANUAL' }] },
        error: 'field "nope" does not exist on "opportunity"',
      },
      {
        overrides: { ownerWorkspaceMemberId: randomUUID() },
        error: 'is not a member of the workspace',
      },
      {
        overrides: { responsible: { type: 'AGENT', reference: 'nobody' } },
        error: 'agent "nobody" does not exist',
      },
      {
        overrides: { objectNameSingular: 'company' },
        error: 'is not the object of the view ("opportunity")',
      },
    ])('should refuse a contract when $error', async ({ overrides, error }) => {
      const name = `${PREFIX} invalid contract`;

      expect(
        await runFailing('upsert_complete_view', {
          name,
          objectNameSingular: 'opportunity',
          contract: buildViewContract(overrides),
        }),
      ).toContain(error);
      expect(await countViewsNamed(name)).toBe(0);
    });

    it('should save a VALID contract and keep it when the view is edited later', async () => {
      const name = `${PREFIX} from create_view`;
      const { id } = await run<SavedView>('create_view', {
        name,
        objectNameSingular: 'opportunity',
        contract: buildViewContract({
          events: [{ eventName: 'opportunity.updated', fieldNames: ['stage'] }],
          expiresOn: '2027-06-30',
        }),
      });

      createdViews.push({ id });

      const edited = await run<SavedView>('update_view', {
        id,
        icon: 'IconStar',
      });

      expect(edited.contract).toMatchObject({
        status: 'VALID',
        expectedFreshnessDays: 7,
        expiresOn: '2027-06-30',
        lastDataChangeAt: null,
      });
      expect(await findTasksNaming(name)).toEqual([]);
    });
  });

  describe('a view that already is a team view', () => {
    it.each(['update_view', 'upsert_complete_view'])(
      'should let %s edit "All Companies" without a contract',
      async (toolName) => {
        const { id, name } = await findAllCompaniesView();
        const { sorts, icon, contract } = await run<{
          sorts: { fieldName: string; direction: string }[];
          icon: string;
          contract: null;
        }>('get_view', { id });

        expect(contract).toBeNull();

        const editedConfiguration = await run(toolName, {
          id,
          name: `${PREFIX} edited by ${toolName}`,
          icon: 'IconStar',
          sorts: [{ fieldName: 'name', direction: 'ASC' }],
        });

        await run(toolName, {
          id,
          name,
          icon,
          visibility: 'WORKSPACE',
          sorts: sorts.map(({ fieldName, direction }) => ({
            fieldName,
            direction,
          })),
        });

        expect(editedConfiguration).toMatchObject({
          name: `${PREFIX} edited by ${toolName}`,
          icon: 'IconStar',
          visibility: 'WORKSPACE',
          sorts: [{ fieldName: 'name', direction: 'ASC' }],
          contract: null,
        });
      },
    );
  });

  describe('a contract without an owner', () => {
    const { ownerWorkspaceMemberId: _owner, ...contract } = buildViewContract({
      events: [{ eventName: 'proposal sent', fieldNames: ['stage'] }],
    });

    it.each(['create_view', 'upsert_complete_view'])(
      'should make the member who calls %s its owner',
      async (toolName) => {
        const name = `${PREFIX} owned by the caller of ${toolName}`;
        const { id } = await run<SavedView>(
          toolName,
          { name, objectNameSingular: 'opportunity', contract },
          APPLE_JANE_ADMIN_ACCESS_TOKEN,
        );

        createdViews.push({ id });

        expect(await run('get_view_contract', { viewId: id })).toMatchObject({
          contract: {
            ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
          },
        });
        expect(await findTasksNaming(name)).toEqual([
          expect.objectContaining({
            assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
          }),
        ]);
      },
    );

    it('should make the member who calls set_view_contract its owner', async () => {
      const { id } = await createView('owner by default', {
        contract: buildViewContract(),
      });

      await run(
        'set_view_contract',
        { viewId: id, contract },
        APPLE_JANE_ADMIN_ACCESS_TOKEN,
      );

      expect(await run('get_view_contract', { viewId: id })).toMatchObject({
        contract: {
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
        },
      });
    });

    it('should still ask an API key for the owner', async () => {
      expect(
        await runFailing('upsert_complete_view', {
          name: `${PREFIX} without owner`,
          objectNameSingular: 'opportunity',
          contract,
        }),
      ).toMatch(/Missing: ownerWorkspaceMemberId$/);
    });
  });

  it('should leave no view, contract or task when create_view cannot create a column', async () => {
    const name = `${PREFIX} repeated column`;
    const countContracts = async () =>
      (
        await global.testDataSource.query(
          `SELECT count(*)::int AS "count" FROM core."viewContract"`,
        )
      )[0].count;
    const contractCount = await countContracts();

    await runFailing('create_view', {
      name,
      objectNameSingular: 'opportunity',
      fieldNames: ['name', 'stage', 'stage'],
      contract: buildViewContract({
        events: [{ eventName: 'proposal sent', fieldNames: ['stage'] }],
      }),
    });

    expect(await countViewsNamed(name)).toBe(0);
    expect(await countContracts()).toBe(contractCount);
    expect(await findTasksNaming(name)).toEqual([]);
  });

  describe('views behind dashboard widgets', () => {
    let repairObjectId: string;

    beforeAll(async () => {
      const { data } = await createOneObjectMetadata({
        input: {
          nameSingular: 'repair',
          namePlural: 'repairs',
          labelSingular: 'Repair',
          labelPlural: 'Repairs',
          icon: 'IconTool',
        },
        gqlFields: 'id',
      });

      repairObjectId = data.createOneObject.id;

      for (const field of [
        {
          name: 'status',
          label: 'Status',
          type: FieldMetadataType.SELECT,
          options: [
            {
              label: 'Open',
              value: 'OPEN',
              color: 'blue' as const,
              position: 0,
            },
            {
              label: 'Done',
              value: 'DONE',
              color: 'green' as const,
              position: 1,
            },
          ],
        },
        { name: 'amount', label: 'Amount', type: FieldMetadataType.NUMBER },
      ]) {
        await createOneFieldMetadata({
          input: { ...field, objectMetadataId: repairObjectId },
          expectToFail: false,
        });
      }
    });

    afterAll(async () => {
      await updateOneObjectMetadata({
        input: {
          idToUpdate: repairObjectId,
          updatePayload: { isActive: false },
        },
        expectToFail: false,
      });
      await deleteOneObjectMetadata({
        input: { idToDelete: repairObjectId },
        expectToFail: false,
      });
    });

    it('should run step 1 of the RECORD_TABLE example of the dashboard skill', async () => {
      const [{ content }] = await global.testDataSource.query(
        `SELECT "content" FROM core."skill" WHERE "name" = 'dashboard-building' LIMIT 1`,
      );
      const step = content.match(
        /Step 1 — upsert_complete_view: (\{.*?\n\}) →/s,
      )?.[1];

      jestExpectToBeDefined(step);

      const view = await run<SavedView & { type: string }>(
        'upsert_complete_view',
        JSON.parse(step),
      );

      expect(view).toMatchObject({
        type: 'TABLE_WIDGET',
        visibility: 'WORKSPACE',
        contract: null,
        fields: [
          { fieldName: 'name' },
          { fieldName: 'status' },
          { fieldName: 'amount' },
        ],
      });
    });

    it('should let create_view back a widget without a contract', async () => {
      expect(
        await run('create_view', {
          name: `${PREFIX} widget`,
          objectNameSingular: 'repair',
          type: 'TABLE_WIDGET',
        }),
      ).toMatchObject({ type: 'TABLE_WIDGET', visibility: 'WORKSPACE' });
    });

    it('should ask for a contract to turn a widget view into a table, through update_view and GraphQL', async () => {
      const { id } = await run<SavedView>('create_view', {
        name: `${PREFIX} widget to table`,
        objectNameSingular: 'repair',
        type: 'TABLE_WIDGET',
      });

      expect(await runFailing('update_view', { id, type: 'TABLE' })).toBe(
        REQUIRED_ERROR,
      );

      const response = await makeMetadataApiRequest({
        query: gql`
          mutation UpdateView($id: String!, $input: UpdateViewInput!) {
            updateView(id: $id, input: $input) {
              id
            }
          }
        `,
        variables: { id, input: { id, type: 'TABLE' } },
      });

      expect(response.body.errors[0].extensions.subCode).toBe(
        'VIEW_CONTRACT_REQUIRED',
      );
      expect(await run('get_view', { id })).toMatchObject({
        type: 'TABLE_WIDGET',
        contract: null,
      });

      expect(
        await run('update_view', { id, name: `${PREFIX} widget renamed` }),
      ).toMatchObject({ type: 'TABLE_WIDGET', contract: null });
      expect(
        await run('update_view', {
          id,
          type: 'TABLE',
          contract: buildViewContract({
            objectNameSingular: 'repair',
            fieldSources: [{ fieldName: 'status', source: 'MANUAL' }],
          }),
        }),
      ).toMatchObject({ type: 'TABLE', contract: { status: 'VALID' } });
    });

    it('should create a team view with the contract of the demo seeding skill', async () => {
      const [{ content }] = await global.testDataSource.query(
        `SELECT "content" FROM core."skill" WHERE "name" = 'workspace-demo-seeding' LIMIT 1`,
      );
      const contract = content.match(/^\{ "purpose": .*\}$/m)?.[0];

      jestExpectToBeDefined(contract);

      const { id } = await run<SavedView>(
        'create_view',
        {
          name: `${PREFIX} demo`,
          objectNameSingular: 'repair',
          contract: JSON.parse(contract),
        },
        APPLE_JANE_ADMIN_ACCESS_TOKEN,
      );

      expect(await run('get_view_contract', { viewId: id })).toMatchObject({
        contract: {
          status: 'VALID',
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
        },
      });
    });
  });

  describe('R2.2: an event without an active trigger', () => {
    it('should save the view as INCOMPLETE and create a task its owner can read', async () => {
      const { id, visibility, contract } = await createView('proposals', {
        contract: buildViewContract({
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
          events: [
            { eventName: 'proposal sent', fieldNames: ['stage'] },
            {
              eventName: 'opportunity.updated',
              fieldNames: ['amount'],
              responsible: { type: 'AGENT', reference: agentId },
            },
          ],
        }),
      });

      expect({ visibility, status: contract?.status }).toEqual({
        visibility: 'WORKSPACE',
        status: 'INCOMPLETE',
      });
      expect(await findTasksNaming(`${PREFIX} proposals`)).toEqual([
        {
          id: expect.any(String),
          title: `Completa el contrato de la vista «${PREFIX} proposals»: sin disparador activo para proposal sent`,
          status: 'TODO',
          assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.JANE,
        },
      ]);

      expect(
        await run('set_view_contract', {
          viewId: id,
          contract: buildViewContract({
            events: [
              {
                eventName: 'proposal sent',
                fieldNames: ['stage'],
                responsible: { type: 'INTEGRATION', reference: 'odoo' },
              },
            ],
          }),
        }),
      ).toEqual({ viewId: id, status: 'VALID', missingTriggers: [] });
    });

    it('should keep one task while the same triggers are missing, even once its owner finishes it', async () => {
      const name = `${PREFIX} saved twice`;
      const buildContract = (ownerWorkspaceMemberId: string) =>
        buildViewContract({
          ownerWorkspaceMemberId,
          events: [{ eventName: 'proposal sent', fieldNames: ['stage'] }],
        });
      const { id } = await createView('saved twice', {
        contract: buildContract(WORKSPACE_MEMBER_DATA_SEED_IDS.JANE),
      });
      const [task, ...otherTasks] = await findTasksNaming(name);

      expect(task.assigneeId).toBe(WORKSPACE_MEMBER_DATA_SEED_IDS.JANE);
      expect(otherTasks).toEqual([]);

      const saveFor = (ownerWorkspaceMemberId: string) =>
        run('set_view_contract', {
          viewId: id,
          contract: buildContract(ownerWorkspaceMemberId),
        });

      await saveFor(WORKSPACE_MEMBER_DATA_SEED_IDS.JANE);
      expect(await findTasksNaming(name)).toEqual([task]);

      await saveFor(WORKSPACE_MEMBER_DATA_SEED_IDS.TIM);
      expect(await findTasksNaming(name)).toEqual([
        { ...task, assigneeId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM },
      ]);

      const response = await makeGraphqlApiRequest({
        query: gql`
          mutation FinishTask($id: UUID!) {
            updateTask(id: $id, data: { status: DONE }) {
              id
            }
          }
        `,
        variables: { id: task.id },
      });

      expect(response.body.errors).toBeUndefined();

      await saveFor(WORKSPACE_MEMBER_DATA_SEED_IDS.TIM);
      expect(await findTasksNaming(name)).toEqual([
        expect.objectContaining({ id: task.id, status: 'DONE' }),
      ]);
    });

    it('should accept the active workflow of the event and only that one', async () => {
      const { id } = await createView('people', {
        objectNameSingular: 'person',
        contract: buildViewContract({ objectNameSingular: 'person' }),
      });
      const setResponsible = (reference: string) =>
        run<{ missingTriggers: string[] }>('set_view_contract', {
          viewId: id,
          contract: buildViewContract({
            objectNameSingular: 'person',
            events: [
              {
                eventName: 'person.upserted',
                fieldNames: ['name'],
                responsible: { type: 'WORKFLOW', reference },
              },
            ],
          }),
        });

      expect(
        (await setResponsible('Create company when adding a new person'))
          .missingTriggers,
      ).toEqual([]);
      expect((await setResponsible('Quick Lead')).missingTriggers).toEqual([
        'person.upserted',
      ]);
    });
  });

  describe('R3.1: reading contracts', () => {
    it('should list the views of an event with their fields, only in their workspace', async () => {
      const eventName = 'opportunity.updated';
      const buildEventContract = (fieldNames: string[]) => ({
        contract: buildViewContract({ events: [{ eventName, fieldNames }] }),
      });
      const stageView = await createView(
        'by stage',
        buildEventContract(['stage']),
      );
      const amountView = await createView(
        'by amount',
        buildEventContract(['amount', 'closeDate']),
      );
      const foreignView = await createView(
        'foreign',
        buildEventContract(['name']),
        ycombinatorToken,
      );

      const listByEvent = async (token?: string) =>
        (
          await run<{ views: EventView[] }>(
            'list_views_by_event',
            { eventName },
            token,
          )
        ).views;

      const views = await listByEvent();

      for (const { view, fieldNames } of [
        { view: stageView, fieldNames: ['stage'] },
        { view: amountView, fieldNames: ['amount', 'closeDate'] },
      ]) {
        expect(views.find(({ viewId }) => viewId === view.id)).toMatchObject({
          fieldNames,
          ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
        });
      }

      expect(views.map(({ viewId }) => viewId)).not.toContain(foreignView.id);
      expect(
        (await listByEvent(ycombinatorToken)).map(({ viewId }) => viewId),
      ).toEqual([foreignView.id]);

      for (const toolName of ['get_view_contract', 'set_view_contract']) {
        expect(
          await runFailing(
            toolName,
            { viewId: stageView.id, contract: buildViewContract() },
            ycombinatorToken,
          ),
        ).toBe(`VIEW_NOT_FOUND: View with id ${stageView.id} not found`);
      }

      await run('update_view', { id: stageView.id, name: `${PREFIX} renamed` });

      expect(
        await run('get_view_contract', { viewId: stageView.id }),
      ).toMatchObject({
        viewName: `${PREFIX} renamed`,
        contract: { events: [{ eventName, fieldNames: ['stage'] }] },
      });

      const { views: incompleteViews } = await run<{
        views: { viewId: string; contractStatus: string }[];
      }>('list_view_contracts', { status: 'INCOMPLETE' }, ycombinatorToken);

      expect(incompleteViews).toEqual([
        expect.objectContaining({
          viewId: foreignView.id,
          contractStatus: 'INCOMPLETE',
        }),
      ]);
    });

    it('should not give a contract to an unlisted view, nor show one that another member unlisted', async () => {
      const { id } = await run<SavedView>(
        'create_view',
        {
          name: `${PREFIX} private`,
          objectNameSingular: 'opportunity',
          visibility: 'UNLISTED',
        },
        APPLE_JANE_ADMIN_ACCESS_TOKEN,
      );

      createdViews.push({ id, token: APPLE_JANE_ADMIN_ACCESS_TOKEN });

      expect(
        await runFailing(
          'set_view_contract',
          { viewId: id, contract: buildViewContract() },
          APPLE_JANE_ADMIN_ACCESS_TOKEN,
        ),
      ).toBe(
        'INVALID_VIEW_DATA: Only team views (visibility WORKSPACE) have a contract',
      );
      expect(await runFailing('get_view_contract', { viewId: id })).toContain(
        'VIEW_MODIFY_PERMISSION_DENIED',
      );
    });
  });

  describe('the interface, behind VIEW_CONTRACT_ENFORCED_IN_UI', () => {
    let objectMetadataId: string;

    const createThroughGraphql = async (name: string, visibility?: string) => {
      const response = await makeMetadataApiRequest({
        query: gql`
          mutation CreateView($input: CreateViewInput!) {
            createView(input: $input) {
              id
            }
          }
        `,
        variables: {
          input: { name, icon: 'IconList', objectMetadataId, visibility },
        },
      });
      const id = response.body.data?.createView?.id;

      if (id) {
        createdViews.push({ id, token: APPLE_JANE_ADMIN_ACCESS_TOKEN });
      }

      return { id, errors: response.body.errors };
    };

    const updateThroughGraphql = (id: string, input: object) =>
      makeMetadataApiRequest({
        query: gql`
          mutation UpdateView($id: String!, $input: UpdateViewInput!) {
            updateView(id: $id, input: $input) {
              id
            }
          }
        `,
        variables: { id, input },
      });

    beforeAll(async () => {
      ({ objectMetadataId } = await createView('for the interface', {
        contract: buildViewContract(),
      }));
    });

    const withEnforcement = async <TResult>(
      value: boolean,
      work: () => Promise<TResult>,
    ): Promise<TResult> => {
      await createConfigVariable({
        input: { key: 'VIEW_CONTRACT_ENFORCED_IN_UI', value },
      });

      try {
        return await work();
      } finally {
        await deleteConfigVariable({
          input: { key: 'VIEW_CONTRACT_ENFORCED_IN_UI' },
        });
      }
    };

    it('should not ask for a contract while the variable is false', () =>
      withEnforcement(false, async () => {
        const { id, errors } = await createThroughGraphql(`${PREFIX} flag off`);

        expect(errors).toBeUndefined();
        expect(
          (await updateThroughGraphql(id, { icon: 'IconStar' })).body.errors,
        ).toBeUndefined();
      }));

    it('should ask GraphQL and REST for it to create or share a team view, not to edit one', async () => {
      const { id } = await withEnforcement(false, () =>
        createThroughGraphql(`${PREFIX} before the flag`),
      );
      const { id: unlistedId } = await createThroughGraphql(
        `${PREFIX} unlisted before the flag`,
        'UNLISTED',
      );
      const [{ id: standardViewId, icon: standardViewIcon }] =
        await global.testDataSource.query(
          `SELECT v."id", v."icon" FROM core."view" v
           JOIN core."application" a ON a."id" = v."applicationId"
           WHERE a."name" = 'Standard' AND v."type" = 'TABLE' AND v."objectMetadataId" = $1
           LIMIT 1`,
          [objectMetadataId],
        );

      await withEnforcement(true, async () => {
        const refusedName = `${PREFIX} refused by the interface`;

        for (const errors of [
          (await createThroughGraphql(refusedName)).errors,
          (await updateThroughGraphql(unlistedId, { visibility: 'WORKSPACE' }))
            .body.errors,
        ]) {
          expect(errors[0]).toMatchObject({
            message: `${REQUIRED_MESSAGE} ${MEMBER_ITEMS}`,
            extensions: {
              code: 'BAD_USER_INPUT',
              subCode: 'VIEW_CONTRACT_REQUIRED',
            },
          });
        }

        for (const { items, ...request } of [
          {
            method: 'post' as const,
            path: '/metadata/views',
            body: { name: refusedName, icon: 'IconList', objectMetadataId },
            items: ALL_ITEMS,
          },
          {
            method: 'patch' as const,
            path: `/metadata/views/${unlistedId}`,
            body: { visibility: 'WORKSPACE' },
            bearer: APPLE_JANE_ADMIN_ACCESS_TOKEN,
            items: MEMBER_ITEMS,
          },
        ]) {
          const response = await makeRestApiRequest(request);

          expect(response.status).toBe(400);
          expect(JSON.stringify(response.body)).toContain(
            `${REQUIRED_MESSAGE} ${items}"`,
          );
          expect(response.body.code).toBe('VIEW_CONTRACT_REQUIRED');
        }

        expect(await countViewsNamed(refusedName)).toBe(0);
        expect(
          await run(
            'get_view',
            { id: unlistedId },
            APPLE_JANE_ADMIN_ACCESS_TOKEN,
          ),
        ).toMatchObject({ visibility: 'UNLISTED', contract: null });

        expect(
          (await createThroughGraphql(`${PREFIX} unlisted`, 'UNLISTED')).errors,
        ).toBeUndefined();

        for (const [viewId, icon] of [
          [id, 'IconStar'],
          [standardViewId, standardViewIcon],
        ]) {
          expect(
            (await updateThroughGraphql(viewId, { icon })).body.errors,
          ).toBeUndefined();
        }

        const restEdit = await makeRestApiRequest({
          method: 'patch',
          path: `/metadata/views/${id}`,
          body: { icon: 'IconList' },
        });

        expect(restEdit.status).toBe(200);
        expect(await run('get_view', { id })).toMatchObject({
          icon: 'IconList',
          contract: null,
        });
      });
    });
  });
});
