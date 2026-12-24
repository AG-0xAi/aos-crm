import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { buildViewContractDraft } from '@/views/view-contract/utils/buildViewContractDraft';
import { buildViewContractInput } from '@/views/view-contract/utils/buildViewContractInput';
import { getViewContractDraftMissingItems } from '@/views/view-contract/utils/getViewContractDraftMissingItems';
import {
  ViewContractFieldSource,
  type ViewContractFormQuery,
  ViewContractResponsibleType,
  ViewContractStatus,
} from '~/generated-metadata/graphql';

const agentOption: ViewContractResponsibleOption = {
  type: ViewContractResponsibleType.AGENT,
  id: 'agent-id',
  workspaceWorkflowId: null,
  name: 'sales-agent',
  label: 'Sales agent',
  hasActiveTrigger: true,
  isSelectable: true,
};

const contract: NonNullable<ViewContractFormQuery['viewContract']> = {
  viewId: 'view-id',
  status: ViewContractStatus.VALID,
  purpose: 'Chase proposals',
  universe: {
    objectNameSingular: 'opportunity',
    filterDescription: 'Open opportunities',
  },
  fieldSources: [
    {
      fieldName: 'stage',
      source: ViewContractFieldSource.AGENT,
      note: 'Written from the chat',
    },
    { fieldName: 'deleted', source: ViewContractFieldSource.MANUAL },
  ],
  events: [
    {
      eventName: 'opportunity.updated',
      fieldNames: ['stage', 'deleted'],
      responsible: {
        type: ViewContractResponsibleType.AGENT,
        reference: 'sales-agent',
      },
    },
    {
      eventName: 'invoice paid',
      fieldNames: ['amount'],
      responsible: {
        type: ViewContractResponsibleType.INTEGRATION,
        reference: 'Billing',
      },
    },
  ],
  responsible: {
    type: ViewContractResponsibleType.WORKFLOW,
    reference: 'gone-workflow',
  },
  ownerWorkspaceMemberId: 'member-id',
  expectedFreshnessDays: 14,
  expiresOn: '2027-01-31',
};

const buildDraft = (
  savedContract: ViewContractFormQuery['viewContract'] = contract,
) =>
  buildViewContractDraft({
    contract: savedContract,
    visibleFieldNames: ['name', 'stage'],
    objectFieldNames: ['name', 'stage', 'amount'],
    responsibleOptions: [agentOption],
  });

describe('view contract draft', () => {
  it('keeps a saved contract, drops deleted fields and adds the visible ones', () => {
    const draft = buildDraft();

    expect(getViewContractDraftMissingItems(draft)).toEqual([
      'the source of every field',
    ]);
    expect(buildViewContractInput(draft, 'opportunity')).toEqual({
      purpose: 'Chase proposals',
      universe: {
        objectNameSingular: 'opportunity',
        filterDescription: 'Open opportunities',
      },
      fieldSources: [
        {
          fieldName: 'stage',
          source: ViewContractFieldSource.AGENT,
          note: 'Written from the chat',
        },
      ],
      events: [
        {
          eventName: 'opportunity.updated',
          fieldNames: ['stage'],
          responsible: {
            type: ViewContractResponsibleType.AGENT,
            reference: 'agent-id',
          },
        },
        {
          eventName: 'invoice paid',
          fieldNames: ['amount'],
          responsible: {
            type: ViewContractResponsibleType.INTEGRATION,
            reference: 'Billing',
          },
        },
      ],
      responsible: {
        type: ViewContractResponsibleType.WORKFLOW,
        reference: 'gone-workflow',
      },
      ownerWorkspaceMemberId: 'member-id',
      expectedFreshnessDays: 14,
      expiresOn: '2027-01-31',
    });
  });

  it('recognises a workflow by its workspace id', () => {
    const draft = buildViewContractDraft({
      contract: {
        ...contract,
        responsible: {
          type: ViewContractResponsibleType.WORKFLOW,
          reference: 'workspace-workflow-id',
        },
      },
      visibleFieldNames: [],
      objectFieldNames: [],
      responsibleOptions: [
        {
          type: ViewContractResponsibleType.WORKFLOW,
          id: 'workflow-id',
          workspaceWorkflowId: 'workspace-workflow-id',
          name: 'Follow up',
          label: 'Follow up',
          hasActiveTrigger: true,
          isSelectable: true,
        },
      ],
    });

    expect(draft.responsibleKey).toBe('WORKFLOW:workflow-id');
  });

  it.each([
    { savedContract: null, owner: 'current-member-id' },
    { savedContract: contract, owner: 'member-id' },
  ])('preselects $owner as owner', ({ savedContract, owner }) => {
    expect(
      buildViewContractDraft({
        contract: savedContract,
        visibleFieldNames: [],
        objectFieldNames: [],
        responsibleOptions: [],
        currentWorkspaceMemberId: 'current-member-id',
      }).ownerWorkspaceMemberId,
    ).toBe(owner);
  });

  it('starts without guessing anything but the default freshness', () => {
    const draft = buildDraft(null);

    expect(draft.fieldSources).toEqual([
      { fieldName: 'name', source: null },
      { fieldName: 'stage', source: null },
    ]);
    expect(draft).toMatchObject({
      purpose: '',
      events: [],
      responsibleKey: null,
      ownerWorkspaceMemberId: null,
      expectedFreshnessDays: '7',
    });
    expect(getViewContractDraftMissingItems(draft)).toEqual([
      'purpose',
      'which records it shows',
      'the source of every field',
      'who keeps it up to date',
      'owner',
    ]);
  });

  it.each(['0', '1.5', '', '3651'])(
    'refuses %p as days of freshness',
    (expectedFreshnessDays) => {
      expect(
        getViewContractDraftMissingItems({
          ...buildDraft(),
          expectedFreshnessDays,
        }),
      ).toContain('a freshness between 1 and 3650 days');
    },
  );
});
