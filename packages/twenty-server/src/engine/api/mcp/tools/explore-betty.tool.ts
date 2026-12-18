import { z } from 'zod';

import {
  BETTY_USE_CASES,
  type BettyUseCase,
} from 'src/engine/api/mcp/catalog/betty-use-case-catalog.data';
import { BETTY_TEMPLATES } from 'src/engine/api/mcp/constants/betty-template-catalog.constant';
import { getBettyTemplateState } from 'src/engine/api/mcp/utils/get-betty-template-state.util';
import { normalizeBettySearchText } from 'src/engine/api/mcp/utils/normalize-betty-search-text.util';
import { type ApplicationLookupService } from 'src/engine/core-modules/application/application-lookup/application-lookup.service';
import { type ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';

export const EXPLORE_BETTY_TOOL_NAME = 'explore_betty';

const EXAMPLES_PER_CATEGORY = 2;

const HOW_TO_GO_DEEPER =
  'Call explore_betty again with a category name to see every case in it, or call search_use_cases with free text to find cases by what the person wants to do.';

export const exploreBettyInputSchema = z.object({
  category: z
    .string()
    .optional()
    .describe(
      'A category name from a previous explore_betty call, e.g. "Finanzas". Case and accent insensitive. Omit it to see all categories.',
    ),
});

type ExploreBettyExample = { title: string; prompt: string };

export type ExploreBettyOverview = {
  categories: {
    name: string;
    count: number;
    examples: ExploreBettyExample[];
  }[];
  templates: {
    id: string;
    title: string;
    description: { es: string; en: string };
    installed: boolean;
  }[];
  howToGoDeeper: string;
};

export type ExploreBettyCategoryResult = {
  category: string;
  cases: {
    title: string;
    goal: string;
    prompt: string;
    connectors: string[];
  }[];
};

export type ExploreBettyUnknownCategoryResult = {
  validCategories: string[];
  message: string;
};

export type ExploreBettyResult =
  | ExploreBettyOverview
  | ExploreBettyCategoryResult
  | ExploreBettyUnknownCategoryResult;

const groupByCategory = (useCases: BettyUseCase[]) => {
  const byCategory = new Map<string, BettyUseCase[]>();

  for (const useCase of useCases) {
    byCategory.set(useCase.category, [
      ...(byCategory.get(useCase.category) ?? []),
      useCase,
    ]);
  }

  return byCategory;
};

// Array.prototype.sort is stable, so equal levels keep catalog order.
const pickExamples = (useCases: BettyUseCase[]): ExploreBettyExample[] =>
  [...useCases]
    .sort((first, second) => first.level - second.level)
    .slice(0, EXAMPLES_PER_CATEGORY)
    .map((useCase) => ({ title: useCase.title, prompt: useCase.prompts[0] }));

export const createExploreBettyTool = ({
  workspaceId,
  applicationRegistrationLookupService,
  applicationLookupService,
}: {
  workspaceId: string;
  applicationRegistrationLookupService: ApplicationRegistrationLookupService;
  applicationLookupService: ApplicationLookupService;
}) => ({
  description:
    'Show everything Betty can do: the use case categories with how many cases each has and two examples, plus the ready-made templates (such as Finanzas) and whether each is installed. With a category it lists every case in it. ' +
    'Call it when the person asks what Betty can do, for help, for the menu, for examples or for its features ("¿qué puedes hacer?", "ayuda", "menú", "ejemplos", "what can you do"), ' +
    'or asks for something a template covers without naming it ("ayúdame a organizar mis finanzas", "quiero llevar mis gastos", "registra esta compra"). ' +
    'Read-only: it only reads the static catalog and which templates are installed, never the records of this workspace. Never invent a case, template or limit that it does not return.',
  inputSchema: exploreBettyInputSchema,
  execute: async ({
    category,
  }: z.infer<typeof exploreBettyInputSchema>): Promise<ExploreBettyResult> => {
    const byCategory = groupByCategory(BETTY_USE_CASES);

    if (category === undefined || category.trim().length === 0) {
      const states = await Promise.all(
        BETTY_TEMPLATES.map((template) =>
          getBettyTemplateState({
            template,
            workspaceId,
            applicationRegistrationLookupService,
            applicationLookupService,
          }),
        ),
      );

      return {
        categories: [...byCategory].map(([name, useCases]) => ({
          name,
          count: useCases.length,
          examples: pickExamples(useCases),
        })),
        templates: BETTY_TEMPLATES.flatMap((template, index) =>
          states[index].isRegistered
            ? [
                {
                  id: template.id,
                  title: template.title,
                  description: template.description,
                  installed: states[index].isInstalled,
                },
              ]
            : [],
        ),
        howToGoDeeper: HOW_TO_GO_DEEPER,
      };
    }

    const wanted = normalizeBettySearchText(category).trim();
    const match = [...byCategory].find(
      ([name]) => normalizeBettySearchText(name) === wanted,
    );

    if (match === undefined) {
      return {
        validCategories: [...byCategory.keys()],
        message: `Unknown category "${category}". Use one of validCategories.`,
      };
    }

    return {
      category: match[0],
      cases: match[1].map((useCase) => ({
        title: useCase.title,
        goal: useCase.goal,
        prompt: useCase.prompts[0],
        connectors: useCase.connectors,
      })),
    };
  },
});
