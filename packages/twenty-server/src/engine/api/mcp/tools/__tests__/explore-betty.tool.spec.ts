import { BETTY_USE_CASES } from 'src/engine/api/mcp/catalog/betty-use-case-catalog.data';
import { BETTY_TEMPLATES } from 'src/engine/api/mcp/constants/betty-template-catalog.constant';
import {
  createExploreBettyTool,
  type ExploreBettyCategoryResult,
  type ExploreBettyOverview,
  type ExploreBettyUnknownCategoryResult,
} from 'src/engine/api/mcp/tools/explore-betty.tool';

import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const WORKSPACE_A = 'workspace-a';
const WORKSPACE_B = 'workspace-b';

const buildTool = ({
  workspaceId = WORKSPACE_B,
  registered = true,
  installedIn = [WORKSPACE_A],
  availability = ApplicationRegistrationAvailability.ALL,
  grantedTo = [],
}: {
  workspaceId?: string;
  registered?: boolean;
  installedIn?: string[];
  availability?: ApplicationRegistrationAvailability;
  grantedTo?: string[];
} = {}) => {
  const findOneByUniversalIdentifierGlobal = jest.fn(async () =>
    registered
      ? {
          id: 'registration-1',
          sourceType: ApplicationRegistrationSourceType.TARBALL,
          isListed: false,
        }
      : null,
  );
  const findAvailabilityByRegistrationIds = jest.fn(
    async () => new Map([['registration-1', availability]]),
  );
  const findGrantedRegistrationIds = jest.fn(
    async ({ workspaceId: grantedFor }: { workspaceId: string }) =>
      new Set(grantedTo.includes(grantedFor) ? ['registration-1'] : []),
  );
  const findByUniversalIdentifier = jest.fn(
    async ({ workspaceId: lookedUp }: { workspaceId: string }) =>
      installedIn.includes(lookedUp) ? { version: '1.0.0' } : null,
  );

  return {
    tool: createExploreBettyTool({
      workspaceId,
      applicationRegistrationLookupService: {
        findOneByUniversalIdentifierGlobal,
        findGrantedRegistrationIds,
        findAvailabilityByRegistrationIds,
      } as never,
      applicationLookupService: { findByUniversalIdentifier } as never,
    }),
    findOneByUniversalIdentifierGlobal,
    findByUniversalIdentifier,
  };
};

const overview = async (options?: Parameters<typeof buildTool>[0]) =>
  (await buildTool(options).tool.execute({})) as ExploreBettyOverview;

describe('explore_betty template access', () => {
  const templateIds = async (options: Parameters<typeof buildTool>[0]) =>
    (await overview(options)).templates.map((template) => template.id);

  it('offers a GRANTED template only to the workspace holding the grant', async () => {
    const options = {
      availability: ApplicationRegistrationAvailability.GRANTED,
      grantedTo: [WORKSPACE_A],
      installedIn: [],
    };

    await expect(
      templateIds({ ...options, workspaceId: WORKSPACE_A }),
    ).resolves.toEqual([BETTY_TEMPLATES[0].id]);
    await expect(
      templateIds({ ...options, workspaceId: WORKSPACE_B }),
    ).resolves.toEqual([]);
  });

  it('hides a NONE template unless the workspace already installed it', async () => {
    const options = {
      availability: ApplicationRegistrationAvailability.NONE,
      installedIn: [WORKSPACE_A],
    };

    await expect(
      templateIds({ ...options, workspaceId: WORKSPACE_A }),
    ).resolves.toEqual([BETTY_TEMPLATES[0].id]);
    await expect(
      templateIds({ ...options, workspaceId: WORKSPACE_B }),
    ).resolves.toEqual([]);
  });
});

describe('explore_betty', () => {
  it('returns every category, counts that add up to the catalog and two examples each', async () => {
    const result = await overview();
    const catalogCategories = new Set(
      BETTY_USE_CASES.map((useCase) => useCase.category),
    );

    expect(result.categories.map((category) => category.name).sort()).toEqual(
      [...catalogCategories].sort(),
    );
    expect(
      result.categories.reduce((total, category) => total + category.count, 0),
    ).toBe(BETTY_USE_CASES.length);

    for (const category of result.categories) {
      expect(category.examples).toHaveLength(2);

      for (const example of category.examples) {
        expect(example.title.length).toBeGreaterThan(0);
        expect(example.prompt.length).toBeGreaterThan(0);
      }
    }
  });

  it('picks the two lowest-level cases of each category, deterministically', async () => {
    const first = await overview();
    const second = await overview();

    expect(second).toEqual(first);

    for (const category of first.categories) {
      const expected = BETTY_USE_CASES.filter(
        (useCase) => useCase.category === category.name,
      )
        .map((useCase, index) => ({ useCase, index }))
        .sort(
          (left, right) =>
            left.useCase.level - right.useCase.level ||
            left.index - right.index,
        )
        .slice(0, 2)
        .map(({ useCase }) => useCase.title);

      expect(category.examples.map((example) => example.title)).toEqual(
        expected,
      );
    }
  });

  it('shows a registered template with installed true or false per workspace, and nothing of another workspace', async () => {
    const fromA = await overview({ workspaceId: WORKSPACE_A });
    const fromB = await overview({ workspaceId: WORKSPACE_B });

    expect(fromA.templates).toEqual([
      expect.objectContaining({ id: BETTY_TEMPLATES[0].id, installed: true }),
    ]);
    expect(fromB.templates).toEqual([
      expect.objectContaining({ id: BETTY_TEMPLATES[0].id, installed: false }),
    ]);
    expect(JSON.stringify(fromB)).not.toContain(WORKSPACE_A);
  });

  it('hides templates that are not registered on the server', async () => {
    const result = await overview({ registered: false });

    expect(result.templates).toEqual([]);
  });

  it('says how to go deeper', async () => {
    const result = await overview();

    expect(result.howToGoDeeper).toContain('category');
    expect(result.howToGoDeeper).toContain('search_use_cases');
  });

  it('returns exactly the Finanzas cases, case and accent insensitive', async () => {
    const expectedTitles = BETTY_USE_CASES.filter(
      (useCase) => useCase.category === 'Finanzas',
    ).map((useCase) => useCase.title);

    expect(expectedTitles.length).toBeGreaterThan(0);

    for (const spelling of ['Finanzas', 'finanzas', '  FINANZAS ']) {
      const result = (await buildTool().tool.execute({
        category: spelling,
      })) as ExploreBettyCategoryResult;

      expect(result.category).toBe('Finanzas');
      expect(result.cases.map((useCase) => useCase.title)).toEqual(
        expectedTitles,
      );
    }
  });

  it('matches accented category names without the accent', async () => {
    const result = (await buildTool().tool.execute({
      category: 'comunicaciones y correo',
    })) as ExploreBettyCategoryResult;

    expect(result.category).toBe('Comunicaciones y correo');

    const accented = (await buildTool().tool.execute({
      category: 'EMBUDO Y VENTAS',
    })) as ExploreBettyCategoryResult;

    expect(accented.category).toBe('Embudo y ventas');
  });

  it('gives title, goal, first prompt and connectors for each case of a category', async () => {
    const result = (await buildTool().tool.execute({
      category: 'Finanzas',
    })) as ExploreBettyCategoryResult;
    const first = BETTY_USE_CASES.find(
      (useCase) => useCase.category === 'Finanzas',
    );

    expect(result.cases[0]).toEqual({
      title: first?.title,
      goal: first?.goal,
      prompt: first?.prompts[0],
      connectors: first?.connectors,
    });
  });

  it('returns the valid categories for an unknown one instead of throwing', async () => {
    const result = (await buildTool().tool.execute({
      category: 'inexistente',
    })) as ExploreBettyUnknownCategoryResult;

    expect(result.validCategories).toEqual(
      expect.arrayContaining(['Finanzas', 'Embudo y ventas']),
    );
    expect(result.validCategories).toHaveLength(
      new Set(BETTY_USE_CASES.map((useCase) => useCase.category)).size,
    );
    expect(result.message).toContain('inexistente');
  });

  it('reads only the template state: one registration and one install lookup per template', async () => {
    const {
      tool,
      findOneByUniversalIdentifierGlobal,
      findByUniversalIdentifier,
    } = buildTool();

    await tool.execute({});

    expect(findOneByUniversalIdentifierGlobal).toHaveBeenCalledTimes(
      BETTY_TEMPLATES.length,
    );
    expect(findByUniversalIdentifier).toHaveBeenCalledTimes(
      BETTY_TEMPLATES.length,
    );
    expect(findByUniversalIdentifier).toHaveBeenCalledWith({
      universalIdentifier: BETTY_TEMPLATES[0].applicationUniversalIdentifier,
      workspaceId: WORKSPACE_B,
    });
  });

  it('does not touch the template lookups when a category is requested', async () => {
    const { tool, findOneByUniversalIdentifierGlobal } = buildTool();

    await tool.execute({ category: 'Finanzas' });

    expect(findOneByUniversalIdentifierGlobal).not.toHaveBeenCalled();
  });

  it('describes when to call it, with the explore and finance triggers', () => {
    const { description } = buildTool().tool;

    for (const trigger of [
      'qué puedes hacer',
      'ayuda',
      'menú',
      'ejemplos',
      'what can you do',
      'ayúdame a organizar mis finanzas',
      'quiero llevar mis gastos',
      'registra esta compra',
      'Read-only',
    ]) {
      expect(description).toContain(trigger);
    }
  });
});
