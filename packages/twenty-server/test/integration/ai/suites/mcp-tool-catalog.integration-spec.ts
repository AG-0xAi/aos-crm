import { gql } from 'graphql-tag';
import request from 'supertest';
import { generateApiKeyToken } from 'test/integration/graphql/utils/generate-api-key-token.util';
import { createOneRole } from 'test/integration/metadata/suites/role/utils/create-one-role.util';
import { deleteOneRole } from 'test/integration/metadata/suites/role/utils/delete-one-role.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { jestExpectToBeDefined } from 'test/utils/jest-expect-to-be-defined.util.test';
import { ToolCategory } from 'twenty-shared/ai';

import { BETTY_USE_CASES } from 'src/engine/api/mcp/catalog/betty-use-case-catalog.data';

const baseUrl = `http://localhost:${APP_PORT}`;

const postMcp = (body: object, bearer: string, path = '/mcp') =>
  request(baseUrl)
    .post(path)
    .set('Authorization', `Bearer ${bearer}`)
    .set('Content-Type', 'application/json')
    .set('Accept', 'application/json')
    .send(JSON.stringify(body));

const callMcpTool = async (
  bearer: string,
  toolName: string,
  toolArguments: object,
  path = '/mcp',
) => {
  const response = await postMcp(
    {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: toolName, arguments: toolArguments },
      id: '1',
    },
    bearer,
    path,
  ).expect(200);

  return response.body.result as {
    content: { type: string; text: string }[];
    isError: boolean;
  };
};

const getToolCatalog = async (
  bearer: string,
): Promise<Record<string, { name: string; description: string }[]>> => {
  const result = await callMcpTool(bearer, 'get_tool_catalog', {});

  expect(result.isError).toBe(false);

  return JSON.parse(result.content[0].text).catalog;
};

const READ_ONLY_TOOL_NAME_PATTERN = /^(find_|list_|get_|search_)/;

// Dispatch failures come from execute_tool gating or the registry, not the tool itself; their exact wording is
// pinned by the unknown-tools control test below, so drift fails loudly
const DISPATCH_FAILURE_MESSAGE_PATTERN =
  /^Tool ".+" (not found|is not available)$/;

const isDispatchFailure = (result: {
  content: { type: string; text: string }[];
}): boolean => {
  let output: { success?: boolean; message?: string };

  try {
    output = JSON.parse(result.content[0].text);
  } catch {
    return false;
  }

  return (
    output.success === false &&
    DISPATCH_FAILURE_MESSAGE_PATTERN.test(output.message ?? '')
  );
};

// Adding a category here must be a conscious decision, not silent drift
const EXPECTED_CATEGORIES_WITHOUT_READ_ONLY_TOOLS: string[] = [];

const listMcpTools = async (
  bearer: string,
  path: string,
): Promise<
  {
    name: string;
    inputSchema: { type?: string };
    annotations?: {
      readOnlyHint: boolean;
      openWorldHint: boolean;
      destructiveHint: boolean;
    };
  }[]
> => {
  const response = await postMcp(
    { jsonrpc: '2.0', method: 'tools/list', id: '1' },
    bearer,
    path,
  ).expect(200);

  return response.body.result.tools;
};

// CRM-007: search_help_center posts workspace text to a third party, so it is
// excluded from MCP entirely (MCP_EXCLUDED_TOOL_NAMES), in both modes.
const META_MODE_TOOL_NAMES = [
  'execute_tool',
  'explore_betty',
  'get_tool_catalog',
  'install_template',
  'learn_tools',
  'list_object_metadata_names',
  'list_skills',
  'list_templates',
  'load_skills',
  'search_use_cases',
  'start_betty_guide',
];

const DIRECT_MODE_PATH = '/mcp?mode=direct';

const createApiKeyToken = async (roleId: string): Promise<string> => {
  const createResponse = await makeMetadataApiRequest({
    query: gql`
      mutation CreateApiKey($input: CreateApiKeyInput!) {
        createApiKey(input: $input) {
          id
        }
      }
    `,
    variables: {
      input: {
        name: `MCP catalog test key ${roleId}`,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        roleId,
      },
    },
  });

  const apiKeyId = createResponse.body.data?.createApiKey?.id;

  jestExpectToBeDefined(apiKeyId);
  createdApiKeyIds.push(apiKeyId);

  const tokenResponse = await generateApiKeyToken({
    apiKeyId,
    accessToken: APPLE_JANE_ADMIN_ACCESS_TOKEN,
  });

  const token = tokenResponse.body.data?.generateApiKeyToken?.token;

  jestExpectToBeDefined(token);

  return token;
};

const createdApiKeyIds: string[] = [];

describe('MCP tool catalog (integration)', () => {
  let adminApiKeyToken: string;
  let restrictedApiKeyToken: string;
  let restrictedRoleId: string;

  beforeAll(async () => {
    const rolesResponse = await makeMetadataApiRequest({
      query: gql`
        query GetRoles {
          getRoles {
            id
            label
          }
        }
      `,
    });

    const adminRoleId = rolesResponse.body.data?.getRoles?.find(
      (role: { label: string }) => role.label === 'Admin',
    )?.id;

    jestExpectToBeDefined(adminRoleId);

    const { data: restrictedRoleData } = await createOneRole({
      expectToFail: false,
      input: {
        label: 'MCP Catalog Restricted Role',
        description: 'API-key role without settings permissions',
        icon: 'IconKey',
        canUpdateAllSettings: false,
        canAccessAllTools: true,
        canReadAllObjectRecords: true,
        canUpdateAllObjectRecords: false,
        canSoftDeleteAllObjectRecords: false,
        canDestroyAllObjectRecords: false,
        canBeAssignedToUsers: false,
        canBeAssignedToAgents: false,
        canBeAssignedToApiKeys: true,
      },
    });

    restrictedRoleId = restrictedRoleData?.createOneRole?.id as string;
    jestExpectToBeDefined(restrictedRoleId);

    adminApiKeyToken = await createApiKeyToken(adminRoleId);
    restrictedApiKeyToken = await createApiKeyToken(restrictedRoleId);
  });

  afterAll(async () => {
    for (const apiKeyId of createdApiKeyIds) {
      await testDataSource
        .query('DELETE FROM core."apiKey" WHERE id = $1', [apiKeyId])
        .catch(() => {});
    }

    if (restrictedRoleId) {
      await deleteOneRole({
        expectToFail: false,
        input: { idToDelete: restrictedRoleId },
      });
    }
  });

  describe('catalog contract', () => {
    it('should dispatch one read-only tool per advertised category through execute_tool', async () => {
      const catalog = await getToolCatalog(adminApiKeyToken);
      const categories = Object.keys(catalog);

      expect(categories.length).toBeGreaterThan(0);

      const categoriesWithoutReadOnlyTool: string[] = [];

      for (const category of categories) {
        const readOnlyCandidates = catalog[category]
          .filter((tool) => READ_ONLY_TOOL_NAME_PATTERN.test(tool.name))
          .slice(0, 3);

        if (readOnlyCandidates.length === 0) {
          // A write-only category has nothing safe to dispatch in CI
          categoriesWithoutReadOnlyTool.push(category);
          continue;
        }

        let dispatched = false;

        for (const candidate of readOnlyCandidates) {
          const result = await callMcpTool(adminApiKeyToken, 'execute_tool', {
            toolName: candidate.name,
            arguments: {},
          });

          // A tool may return a structured failure on empty arguments; only a dispatch failure means it is unwired
          if (!isDispatchFailure(result)) {
            dispatched = true;
            break;
          }
        }

        expect({ category, dispatched }).toEqual({
          category,
          dispatched: true,
        });
      }

      // Exact equality so gaining or losing a skipped category forces updating the exception list
      expect([...categoriesWithoutReadOnlyTool].sort()).toEqual(
        EXPECTED_CATEGORIES_WITHOUT_READ_ONLY_TOOLS,
      );
    });

    it('should report unknown tools as dispatch failures', async () => {
      const result = await callMcpTool(adminApiKeyToken, 'execute_tool', {
        toolName: 'definitely_not_a_registered_tool',
        arguments: {},
      });

      expect(result.isError).toBe(true);
      expect(isDispatchFailure(result)).toBe(true);
    });
  });

  describe('permission gating', () => {
    it('should expose role tools to an admin-bound API key', async () => {
      const catalog = await getToolCatalog(adminApiKeyToken);

      jestExpectToBeDefined(catalog[ToolCategory.ROLE]);

      const roleToolNames = catalog[ToolCategory.ROLE].map((tool) => tool.name);

      expect(roleToolNames).toEqual(
        expect.arrayContaining(['list_roles', 'create_role', 'update_role']),
      );
    });

    it('should hide role tools from an API key without settings permissions', async () => {
      const catalog = await getToolCatalog(restrictedApiKeyToken);

      expect(catalog[ToolCategory.ROLE]).toBeUndefined();

      const allToolNames = Object.values(catalog)
        .flat()
        .map((tool) => tool.name);

      expect(allToolNames).not.toEqual(expect.arrayContaining(['create_role']));

      // Proves the empty ROLE category is gating rather than a broken catalog
      expect(catalog[ToolCategory.DATABASE_CRUD]?.length).toBeGreaterThan(0);
    });
  });

  describe('start_betty_guide', () => {
    it('is listed in direct mode tools/list', async () => {
      const toolNames = (
        await listMcpTools(adminApiKeyToken, DIRECT_MODE_PATH)
      ).map((tool) => tool.name);

      expect(toolNames).toContain('start_betty_guide');
    });

    it('is listed in plain tools/list, not only behind get_tool_catalog', async () => {
      const toolNames = (await listMcpTools(adminApiKeyToken, '/mcp')).map(
        (tool) => tool.name,
      );

      expect(toolNames).toContain('start_betty_guide');
    });

    it('returns firstMessage and guideSummary when called', async () => {
      const result = await callMcpTool(adminApiKeyToken, 'start_betty_guide', {
        name: 'Andrés',
      });

      expect(result.isError).toBe(false);

      const output = JSON.parse(result.content[0].text) as {
        firstMessage: string;
        guideSummary: string;
        profileNote: string | null;
        nextStep: string;
      };

      expect(output.firstMessage).toContain('Andrés');
      expect(output.guideSummary).toContain('search_use_cases');
      expect(output).toHaveProperty('profileNote');
      expect(output.profileNote).toBeNull();
      expect(output.nextStep.length).toBeGreaterThan(0);
    });
  });

  describe('Betty templates', () => {
    const callTemplateTool = async (
      toolName: string,
      toolArguments: object,
    ) => {
      const result = await callMcpTool(
        adminApiKeyToken,
        toolName,
        toolArguments,
      );

      return {
        isError: result.isError,
        output: JSON.parse(result.content[0].text) as {
          templates?: { id: string }[];
          success?: boolean;
          status?: string;
        },
      };
    };

    it('lists list_templates and install_template on plain /mcp and in direct mode', async () => {
      for (const path of ['/mcp', DIRECT_MODE_PATH]) {
        const toolNames = (await listMcpTools(adminApiKeyToken, path)).map(
          (tool) => tool.name,
        );

        expect(toolNames).toEqual(
          expect.arrayContaining(['list_templates', 'install_template']),
        );
      }
    });

    it('does not list finanzas when it is not registered on the server', async () => {
      const { isError, output } = await callTemplateTool('list_templates', {});

      expect(isError).toBe(false);
      expect(output.templates?.map((template) => template.id)).not.toContain(
        'finanzas',
      );
    });

    it('refuses to install finanzas when it is not registered, and installs nothing', async () => {
      const { isError, output } = await callTemplateTool('install_template', {
        templateId: 'finanzas',
      });

      expect(isError).toBe(true);
      expect(output.success).toBe(false);
      expect(output.status).toBe('unknown_template');

      const after = await callTemplateTool('list_templates', {});

      expect(
        after.output.templates?.map((template) => template.id),
      ).not.toContain('finanzas');
    });

    it('refuses an id that is not in the catalog', async () => {
      const { isError, output } = await callTemplateTool('install_template', {
        templateId: 'not-a-template',
      });

      expect(isError).toBe(true);
      expect(output.success).toBe(false);
      expect(output.status).toBe('unknown_template');
    });
  });

  describe('explore_betty', () => {
    type ExploreOutput = {
      categories?: {
        name: string;
        count: number;
        examples: { title: string; prompt: string }[];
      }[];
      category?: string;
      cases?: { title: string; goal: string; prompt: string }[];
      validCategories?: string[];
    };

    const callExploreBetty = async (toolArguments: object) => {
      const result = await callMcpTool(
        adminApiKeyToken,
        'explore_betty',
        toolArguments,
      );

      return {
        isError: result.isError,
        output: JSON.parse(result.content[0].text) as ExploreOutput,
      };
    };

    it('is listed on plain /mcp and in direct mode', async () => {
      for (const path of ['/mcp', DIRECT_MODE_PATH]) {
        const toolNames = (await listMcpTools(adminApiKeyToken, path)).map(
          (tool) => tool.name,
        );

        expect(toolNames).toContain('explore_betty');
      }
    });

    it('returns every category with two examples when called without arguments', async () => {
      const { isError, output } = await callExploreBetty({});

      expect(isError).toBe(false);
      jestExpectToBeDefined(output.categories);
      expect(output.categories.length).toBeGreaterThan(0);

      for (const category of output.categories) {
        expect(category.examples).toHaveLength(2);
      }

      const totalCount = output.categories.reduce(
        (sum, category) => sum + category.count,
        0,
      );

      expect(totalCount).toBe(BETTY_USE_CASES.length);
    });

    it('lists the Finanzas cases when called with category finanzas', async () => {
      const { isError, output } = await callExploreBetty({
        category: 'finanzas',
      });

      expect(isError).toBe(false);
      expect(output.category).toBe('Finanzas');
      expect(output.cases?.map((useCase) => useCase.title).sort()).toEqual(
        BETTY_USE_CASES.filter((useCase) => useCase.category === 'Finanzas')
          .map((useCase) => useCase.title)
          .sort(),
      );
    });

    it('returns validCategories for an unknown category', async () => {
      const { isError, output } = await callExploreBetty({
        category: 'not-a-category',
      });

      expect(isError).toBe(false);
      expect(output.validCategories).toContain('Finanzas');
    });

    it('lists the betty-explorar prompt in prompts/list', async () => {
      const response = await postMcp(
        { jsonrpc: '2.0', method: 'prompts/list', id: '1' },
        adminApiKeyToken,
      ).expect(200);

      const prompts = response.body.result.prompts as {
        name: string;
        title: string;
      }[];

      expect(
        prompts.find((prompt) => prompt.name === 'betty-explorar')?.title,
      ).toBe('Qué puedo hacer con Betty');
    });
  });

  describe('direct mode', () => {
    it('should list registry tools directly, without the meta-tools or MCP-excluded tools', async () => {
      const toolNames = (
        await listMcpTools(adminApiKeyToken, DIRECT_MODE_PATH)
      ).map((tool) => tool.name);

      expect(toolNames).toEqual(
        expect.arrayContaining(['find_many_companies', 'load_skills']),
      );

      for (const hiddenToolName of [
        'get_tool_catalog',
        'learn_tools',
        'execute_tool',
        'http_request',
        'search_help_center',
      ]) {
        expect(toolNames).not.toContain(hiddenToolName);
      }
    });

    it('should declare an object root on every input schema', async () => {
      const tools = await listMcpTools(adminApiKeyToken, DIRECT_MODE_PATH);

      const toolsWithoutObjectRoot = tools
        .filter((tool) => tool.inputSchema.type !== 'object')
        .map((tool) => tool.name);

      expect(toolsWithoutObjectRoot).toEqual([]);
    });

    it('should call a listed tool by name', async () => {
      const result = await callMcpTool(
        adminApiKeyToken,
        'find_many_companies',
        { limit: 1, select: ['id'] },
        DIRECT_MODE_PATH,
      );

      expect(result.isError).toBe(false);
    });

    it('should refuse MCP-excluded tools called by name', async () => {
      const result = await callMcpTool(
        adminApiKeyToken,
        'http_request',
        {},
        DIRECT_MODE_PATH,
      );

      expect(result.isError).toBe(true);
      expect(isDispatchFailure(result)).toBe(true);
    });

    it('should mark database read tools read-only and keep execute hints on writes', async () => {
      const annotationsByToolName = Object.fromEntries(
        (await listMcpTools(adminApiKeyToken, DIRECT_MODE_PATH)).map((tool) => [
          tool.name,
          tool.annotations,
        ]),
      );

      expect(annotationsByToolName.find_many_people).toEqual({
        readOnlyHint: true,
        openWorldHint: false,
        destructiveHint: false,
      });
      expect(annotationsByToolName.create_one_person).toEqual({
        readOnlyHint: false,
        openWorldHint: true,
        destructiveHint: false,
      });
    });

    it('should keep plain /mcp on the meta-tools', async () => {
      const toolNames = (await listMcpTools(adminApiKeyToken, '/mcp')).map(
        (tool) => tool.name,
      );

      expect([...toolNames].sort()).toEqual(META_MODE_TOOL_NAMES);

      const response = await postMcp(
        {
          jsonrpc: '2.0',
          method: 'tools/call',
          params: {
            name: 'find_many_companies',
            arguments: { limit: 1, select: ['id'] },
          },
          id: '1',
        },
        adminApiKeyToken,
      ).expect(200);

      expect(response.body.error?.message).toBe(
        'Unknown tool: find_many_companies',
      );
    });
  });
});
