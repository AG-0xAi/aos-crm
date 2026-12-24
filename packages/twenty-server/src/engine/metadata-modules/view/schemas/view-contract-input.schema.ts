import { z } from 'zod';

import { DEFAULT_VIEW_CONTRACT_FRESHNESS_DAYS } from 'src/engine/metadata-modules/view/constants/default-view-contract-freshness-days.constant';
import { ViewContractFieldSource } from 'src/engine/metadata-modules/view/enums/view-contract-field-source.enum';

// One instance per use: a shared one becomes a $ref in the JSON schema sent to models
const requiredText = () => z.string().trim().min(1);

// The required items are optional here so that the service can answer with
// VIEW_CONTRACT_REQUIRED and the full list of what is missing.
export const viewContractInputSchema = z.strictObject({
  purpose: z
    .string()
    .trim()
    .optional()
    .describe('Required. What the view is for and which decision it supports.'),
  universe: z
    .strictObject({
      objectNameSingular: requiredText().describe(
        'Object the view lists (e.g. "opportunity"). Must be the object of the view.',
      ),
      filterDescription: requiredText().describe(
        'Which records are in the view, in words (e.g. "open opportunities with a proposal").',
      ),
    })
    .optional()
    .describe('Required. Base object and a description of its filter.'),
  fieldSources: z
    .array(
      z.strictObject({
        fieldName: requiredText(),
        source: z.enum(ViewContractFieldSource),
        note: z.string().trim().optional(),
      }),
    )
    .optional()
    .describe(
      'Required, at least one. Where the value of each field comes from.',
    ),
  events: z
    .array(
      z.strictObject({
        eventName: requiredText().describe(
          'Record event (e.g. "opportunity.updated") or a business event label (e.g. "proposal sent").',
        ),
        fieldNames: z
          .array(requiredText())
          .describe('Fields of the view this event writes.'),
        responsible: z
          .strictObject({
            type: z.enum(['AGENT', 'WORKFLOW', 'INTEGRATION']),
            reference: requiredText().describe(
              'Id or name of the agent or workflow, or the name of the integration.',
            ),
          })
          .optional()
          .describe(
            'Who reacts to the event. An agent or workflow needs an active trigger on this event, or an active CRON trigger. An integration is accepted as declared. Omit to accept any active trigger on the event.',
          ),
      }),
    )
    .optional()
    .describe(
      'Required, [] when nothing updates the view automatically. Events that keep the view up to date.',
    ),
  responsible: z
    .strictObject({
      type: z.enum(['AGENT', 'SKILL', 'WORKFLOW']),
      reference: requiredText().describe('Id or name.'),
    })
    .optional()
    .describe('Required. Agent, skill or workflow that maintains the view.'),
  ownerWorkspaceMemberId: z
    .uuid()
    .optional()
    .describe(
      'Workspace member who answers for the view. Defaults to the member who asks. Required only when nobody does, as with an API key or an app.',
    ),
  expectedFreshnessDays: z
    .number()
    .int()
    .min(1)
    .max(3650)
    .optional()
    .default(DEFAULT_VIEW_CONTRACT_FRESHNESS_DAYS)
    .describe('Days without data changes after which the view is stale.'),
  expiresOn: z.iso
    .date()
    .optional()
    .describe('Optional expiry date, YYYY-MM-DD.'),
});
