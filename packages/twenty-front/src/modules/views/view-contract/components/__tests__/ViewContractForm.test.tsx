import { type MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider as JotaiProvider } from 'jotai';
import { type ComponentProps } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

import { ViewContractForm } from '@/views/view-contract/components/ViewContractForm';
import { type ViewContractDraft } from '@/views/view-contract/types/ViewContractDraft';
import {
  ViewContractFieldSource,
  ViewContractMissingTriggersDocument,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

i18n.load({ [SOURCE_LOCALE]: {} });
i18n.activate(SOURCE_LOCALE);

const eventInput = { eventName: 'proposal sent', fieldNames: ['stage'] };

const completeDraft: ViewContractDraft = {
  purpose: 'Chase proposals',
  filterDescription: 'Open opportunities',
  fieldSources: [
    { fieldName: 'stage', source: ViewContractFieldSource.MANUAL },
  ],
  events: [],
  responsibleKey: 'SKILL:skill-id',
  ownerWorkspaceMemberId: 'member-id',
  expectedFreshnessDays: '7',
  expiresOn: '',
};

const draftWithEvent: ViewContractDraft = {
  ...completeDraft,
  events: [
    { ...eventInput, id: 'event-1', responsibleKey: null, integrationName: '' },
  ],
};

const buildTriggerCheckMock = (
  outcome: { missingTriggers: string[] } | { error: Error },
): MockedResponse => ({
  request: {
    query: ViewContractMissingTriggersDocument,
    variables: { events: [eventInput] },
  },
  ...('error' in outcome
    ? outcome
    : {
        result: {
          data: { viewContractMissingTriggers: outcome.missingTriggers },
        },
      }),
});

const renderForm = ({
  mocks = [],
  ...props
}: Partial<ComponentProps<typeof ViewContractForm>> & {
  mocks?: MockedResponse[];
} = {}) => {
  const onSave = jest.fn();

  render(
    <JotaiProvider>
      <I18nProvider i18n={i18n}>
        <MockedProvider mocks={mocks}>
          <ViewContractForm
            objectNameSingular="opportunity"
            fields={[{ name: 'stage', label: 'Stage' }]}
            members={[{ id: 'member-id', name: 'Tim Apple' }]}
            responsibleOptions={[
              {
                type: ViewContractResponsibleType.SKILL,
                id: 'skill-id',
                workspaceWorkflowId: null,
                name: 'view-building',
                label: 'View Building',
                hasActiveTrigger: false,
                isSelectable: true,
              },
            ]}
            initialDraft={completeDraft}
            shouldPublish
            isSaving={false}
            onSave={onSave}
            onCancel={jest.fn()}
            // oxlint-disable-next-line react/jsx-props-no-spreading
            {...props}
          />
        </MockedProvider>
      </I18nProvider>
    </JotaiProvider>,
  );

  return { onSave };
};

const getSaveButton = () =>
  screen.getByRole('button', { name: 'Share with the team' });

describe('ViewContractForm', () => {
  it('saves a complete contract without warnings', async () => {
    const { onSave } = renderForm();

    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await userEvent.click(getSaveButton());

    expect(onSave).toHaveBeenCalledWith({
      purpose: 'Chase proposals',
      universe: {
        objectNameSingular: 'opportunity',
        filterDescription: 'Open opportunities',
      },
      fieldSources: [
        { fieldName: 'stage', source: ViewContractFieldSource.MANUAL },
      ],
      events: [],
      responsible: {
        type: ViewContractResponsibleType.SKILL,
        reference: 'skill-id',
      },
      ownerWorkspaceMemberId: 'member-id',
      expectedFreshnessDays: 7,
      expiresOn: undefined,
    });
  });

  it('says the contract will be incomplete, and who gets the task, before it can be saved', async () => {
    const { onSave } = renderForm({
      initialDraft: draftWithEvent,
      mocks: [buildTriggerCheckMock({ missingTriggers: ['proposal sent'] })],
    });

    expect(getSaveButton()).toBeDisabled();
    expect(
      await screen.findByText('This contract will be Incomplete'),
    ).toBeVisible();
    expect(
      screen.getByText(/proposal sent.*Tim Apple will get a task/),
    ).toBeVisible();

    await userEvent.click(getSaveButton());

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ events: [eventInput] }),
    );
  });

  it('says nothing when every event has an active trigger', async () => {
    renderForm({
      initialDraft: draftWithEvent,
      mocks: [buildTriggerCheckMock({ missingTriggers: [] })],
    });

    await waitFor(() => expect(getSaveButton()).toBeEnabled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('admits it when the triggers could not be checked', async () => {
    renderForm({
      initialDraft: draftWithEvent,
      mocks: [buildTriggerCheckMock({ error: new Error('offline') })],
    });

    expect(
      await screen.findByText('The triggers could not be checked'),
    ).toBeVisible();
    expect(getSaveButton()).toBeEnabled();
  });

  it('does not say that a workflow the user cannot see has no active trigger', async () => {
    const reference = '20202020-0000-4000-8000-000000000001';
    const hiddenEvent = {
      eventName: 'opportunity.deleted',
      fieldNames: ['stage'],
    };
    const responsible = {
      type: ViewContractResponsibleType.WORKFLOW,
      reference,
    };
    const hiddenEventDraft = {
      ...hiddenEvent,
      id: 'event-2',
      responsibleKey: `WORKFLOW:${reference}`,
      integrationName: '',
    };
    const buildMock = (events: object[], missingTriggers: string[]) => ({
      request: {
        query: ViewContractMissingTriggersDocument,
        variables: { events },
      },
      result: { data: { viewContractMissingTriggers: missingTriggers } },
    });

    renderForm({
      initialDraft: {
        ...draftWithEvent,
        events: [hiddenEventDraft, ...draftWithEvent.events],
      },
      mocks: [
        buildMock(
          [{ ...hiddenEvent, responsible }, eventInput],
          ['opportunity.deleted', 'proposal sent'],
        ),
        buildMock([{ ...hiddenEvent, responsible }], ['opportunity.deleted']),
      ],
    });

    expect(
      await screen.findByText(/No active trigger covers: proposal sent\./),
    ).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove event 2' }),
    );

    expect(
      await screen.findByText('The triggers could not be checked'),
    ).toBeVisible();
    expect(
      screen.queryByText('This contract will be Incomplete'),
    ).not.toBeInTheDocument();
    expect(getSaveButton()).toBeEnabled();
  });

  it('lists what is missing and does not save', () => {
    renderForm({
      initialDraft: {
        ...completeDraft,
        purpose: ' ',
        ownerWorkspaceMemberId: null,
      },
    });

    expect(screen.getByText('Still missing: purpose, owner')).toBeVisible();
    expect(getSaveButton()).toBeDisabled();
  });

  it('asks for another owner when the saved one is no longer a member', () => {
    renderForm({
      initialDraft: { ...completeDraft, ownerWorkspaceMemberId: 'who-left' },
    });

    expect(screen.getByText('Still missing: owner')).toBeVisible();
    expect(getSaveButton()).toBeDisabled();
  });

  it('shows the name of a saved workflow that no longer has an active trigger', () => {
    renderForm({
      responsibleOptions: [
        {
          type: ViewContractResponsibleType.WORKFLOW,
          id: 'paused-id',
          workspaceWorkflowId: 'paused-workspace-id',
          name: 'Paused workflow',
          label: 'Paused workflow',
          hasActiveTrigger: false,
          isSelectable: true,
        },
      ],
      initialDraft: {
        ...draftWithEvent,
        responsibleKey: null,
        events: [
          { ...draftWithEvent.events[0], responsibleKey: 'WORKFLOW:paused-id' },
        ],
      },
    });

    expect(screen.getByText(/Paused workflow/)).toBeVisible();
    expect(screen.queryByText(/paused-id/)).not.toBeInTheDocument();
  });

  it.each([
    { type: ViewContractResponsibleType.SKILL, label: 'Retired skill' },
    { type: ViewContractResponsibleType.AGENT, label: 'System agent' },
    { type: ViewContractResponsibleType.WORKFLOW, label: 'System workflow' },
  ])('names $label in a contract that uses it', ({ type, label }) => {
    const responsibleOptions = [
      {
        type,
        id: 'hidden-id',
        workspaceWorkflowId: null,
        name: label,
        label,
        hasActiveTrigger: true,
        isSelectable: false,
      },
    ];

    renderForm({
      responsibleOptions,
      initialDraft: { ...completeDraft, responsibleKey: `${type}:hidden-id` },
    });

    expect(screen.getByText(new RegExp(label))).toBeVisible();
    expect(screen.queryByText(/hidden-id/)).not.toBeInTheDocument();
  });

  it('does not offer a responsible that cannot be chosen', async () => {
    renderForm({
      responsibleOptions: [
        {
          type: ViewContractResponsibleType.SKILL,
          id: 'retired-id',
          workspaceWorkflowId: null,
          name: 'Retired skill',
          label: 'Retired skill',
          hasActiveTrigger: false,
          isSelectable: false,
        },
        {
          type: ViewContractResponsibleType.SKILL,
          id: 'active-id',
          workspaceWorkflowId: null,
          name: 'Active skill',
          label: 'Active skill',
          hasActiveTrigger: false,
          isSelectable: true,
        },
      ],
      initialDraft: { ...completeDraft, responsibleKey: null },
    });

    await userEvent.click(
      screen.getByText('Choose an agent, skill or workflow'),
    );

    expect(await screen.findByText(/Active skill/)).toBeInTheDocument();
    expect(screen.queryByText(/Retired skill/)).not.toBeInTheDocument();
  });

  it.each([
    { type: ViewContractResponsibleType.AGENT, label: 'No longer exists' },
    { type: ViewContractResponsibleType.SKILL, label: 'No longer exists' },
    {
      type: ViewContractResponsibleType.WORKFLOW,
      label: 'You cannot see this workflow: it is private or no longer exists',
    },
  ])(
    'says "$label" instead of the id of a missing $type',
    ({ type, label }) => {
      const reference = '20202020-0000-4000-8000-000000000001';

      renderForm({
        responsibleOptions: [],
        initialDraft: {
          ...completeDraft,
          responsibleKey: `${type}:${reference}`,
        },
      });

      expect(screen.getByText(new RegExp(label))).toBeVisible();
      expect(screen.queryByText(new RegExp(reference))).not.toBeInTheDocument();
    },
  );

  it('says next to the expiry date when the view stops being shared and who is warned', () => {
    renderForm();

    expect(
      screen.getByLabelText('Expires on (optional)'),
    ).toHaveAccessibleDescription(
      'The view is shared until this date, included, and stops being shared with the team the day after. Its owner gets a task three days before.',
    );
  });

  it('shows the server error and keeps what was written', () => {
    renderForm({ saveErrorMessage: 'The owner is not a member' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The view was not sharedThe owner is not a member',
    );
    expect(screen.getByLabelText('What is this view for?')).toHaveValue(
      'Chase proposals',
    );
  });
});
