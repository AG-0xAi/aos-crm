import { Select } from '@/ui/input/components/Select';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { TextArea } from '@/ui/input/components/TextArea';
import { ViewContractEventCard } from '@/views/view-contract/components/ViewContractEventCard';
import { ViewContractTriggerCheckCallout } from '@/views/view-contract/components/ViewContractTriggerCheckCallout';
import { VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY } from '@/views/view-contract/constants/ViewContractIntegrationResponsibleKey';
import { useViewContractMissingTriggers } from '@/views/view-contract/hooks/useViewContractMissingTriggers';
import { type ViewContractDraft } from '@/views/view-contract/types/ViewContractDraft';
import { type ViewContractResponsibleOption } from '@/views/view-contract/types/ViewContractResponsibleOption';
import { buildViewContractInput } from '@/views/view-contract/utils/buildViewContractInput';
import { buildViewContractResponsibleSelectOptions } from '@/views/view-contract/utils/buildViewContractResponsibleSelectOptions';
import { getViewContractDraftMissingItems } from '@/views/view-contract/utils/getViewContractDraftMissingItems';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { isNonEmptyString } from '@sniptt/guards';
import { useId, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { Callout } from 'twenty-ui/components/feedback';
import { Section } from 'twenty-ui/components/layout';
import { IconAlertTriangle, IconPlus } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme';
import { v4 } from 'uuid';
import {
  ViewContractFieldSource,
  type ViewContractInput,
  ViewContractResponsibleType,
} from '~/generated-metadata/graphql';

const StyledForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[6]};
`;

const StyledFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

const StyledFieldSourceRow = styled.div`
  align-items: center;
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  grid-template-columns: 1fr 1fr;
`;

const StyledRow = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};

  > * {
    flex: 1;
  }
`;

const StyledFooter = styled.div`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
`;

const StyledMissingItems = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  flex: 1;
  font-size: ${themeCssVariables.font.size.sm};
`;

type ViewContractFormProps = {
  objectNameSingular: string;
  fields: { name: string; label: string }[];
  members: { id: string; name: string }[];
  responsibleOptions: ViewContractResponsibleOption[];
  initialDraft: ViewContractDraft;
  shouldPublish: boolean;
  isSaving: boolean;
  saveErrorMessage?: string;
  onSave: (contract: ViewContractInput) => void;
  onCancel: () => void;
};

export const ViewContractForm = ({
  objectNameSingular,
  fields,
  members,
  responsibleOptions,
  initialDraft,
  shouldPublish,
  isSaving,
  saveErrorMessage,
  onSave,
  onCancel,
}: ViewContractFormProps) => {
  const { t } = useLingui();
  const missingItemsId = useId();
  const [draft, setDraft] = useState(initialDraft);
  const triggerCheck = useViewContractMissingTriggers(
    draft.events,
    responsibleOptions,
  );

  const updateDraft = (update: Partial<ViewContractDraft>) =>
    setDraft((currentDraft) => ({ ...currentDraft, ...update }));

  const labelByFieldName = new Map(
    fields.map(({ name, label }) => [name, label]),
  );
  const fieldOptions = fields.map(({ name, label }) => ({
    value: name,
    label,
    color: 'gray' as const,
  }));
  const sourceOptions = [
    { value: ViewContractFieldSource.MANUAL, label: t`Someone types it` },
    { value: ViewContractFieldSource.AGENT, label: t`An agent` },
    { value: ViewContractFieldSource.WORKFLOW, label: t`A workflow` },
    { value: ViewContractFieldSource.INTEGRATION, label: t`An integration` },
    { value: ViewContractFieldSource.FORMULA, label: t`It is calculated` },
  ];
  const selectableResponsibleOptions = responsibleOptions.filter(
    ({ isSelectable }) => isSelectable,
  );
  const triggerResponsibleOptions = selectableResponsibleOptions.filter(
    ({ type, hasActiveTrigger }) =>
      type !== ViewContractResponsibleType.SKILL && hasActiveTrigger,
  );
  const owner = members.find(({ id }) => id === draft.ownerWorkspaceMemberId);
  const missingItems = getViewContractDraftMissingItems({
    ...draft,
    ownerWorkspaceMemberId: owner?.id ?? null,
  });
  const missingItemsText = missingItems.join(', ');
  const isSaveDisabled =
    missingItems.length > 0 || triggerCheck.status === 'checking' || isSaving;

  return (
    <StyledForm>
      <StyledFields>
        <TextArea
          textAreaId="view-contract-purpose"
          label={t`What is this view for?`}
          placeholder={t`Decide which proposals to chase this week`}
          minRows={2}
          maxRows={5}
          value={draft.purpose}
          onChange={(purpose) => updateDraft({ purpose })}
        />
        <TextArea
          textAreaId="view-contract-universe"
          label={t`Which records does it show?`}
          placeholder={t`Open opportunities with a proposal sent`}
          minRows={2}
          maxRows={5}
          value={draft.filterDescription}
          onChange={(filterDescription) => updateDraft({ filterDescription })}
        />
      </StyledFields>

      <Section.Root>
        <Section.Header
          title={t`Source of each field`}
          description={t`Where the value of each field in the view comes from`}
          actions={
            draft.fieldSources.some(({ source }) => !isDefined(source)) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  updateDraft({
                    fieldSources: draft.fieldSources.map((fieldSource) => ({
                      ...fieldSource,
                      source:
                        fieldSource.source ?? ViewContractFieldSource.MANUAL,
                    })),
                  })
                }
              >{t`Someone types the rest`}</Button>
            )
          }
        />
        <StyledFields>
          {draft.fieldSources.map(({ fieldName, source }) => {
            const fieldLabel = labelByFieldName.get(fieldName) ?? fieldName;

            return (
              <StyledFieldSourceRow
                key={fieldName}
                role="group"
                aria-label={t`Source of ${fieldLabel}`}
              >
                <span>{fieldLabel}</span>
                <Select<string>
                  dropdownId={`view-contract-source-${fieldName}`}
                  fullWidth
                  emptyOption={{ label: t`Choose a source`, value: '' }}
                  value={source ?? ''}
                  options={sourceOptions}
                  onChange={(value) =>
                    updateDraft({
                      fieldSources: draft.fieldSources.map((fieldSource) =>
                        fieldSource.fieldName === fieldName
                          ? {
                              ...fieldSource,
                              source:
                                sourceOptions.find(
                                  (option) => option.value === value,
                                )?.value ?? null,
                            }
                          : fieldSource,
                      ),
                    })
                  }
                />
              </StyledFieldSourceRow>
            );
          })}
        </StyledFields>
      </Section.Root>

      <Section.Root>
        <Section.Header
          title={t`Events that update it`}
          description={t`What changes the data and who reacts to it. Leave it empty if nothing updates the view automatically.`}
        />
        <StyledFields>
          {draft.events.map((event, index) => (
            <ViewContractEventCard
              key={event.id}
              event={event}
              eventNumber={index + 1}
              objectNameSingular={objectNameSingular}
              fieldOptions={fieldOptions}
              triggerOptions={[
                {
                  value: VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY,
                  label: t`Integration`,
                },
                ...buildViewContractResponsibleSelectOptions({
                  options: triggerResponsibleOptions,
                  knownResponsibles: responsibleOptions,
                  selectedKey: event.responsibleKey,
                }),
              ]}
              onChange={(updatedEvent) =>
                updateDraft({
                  events: draft.events.map((existingEvent) =>
                    existingEvent.id === event.id
                      ? updatedEvent
                      : existingEvent,
                  ),
                })
              }
              onRemove={() =>
                updateDraft({
                  events: draft.events.filter(({ id }) => id !== event.id),
                })
              }
            />
          ))}
          <div>
            <Button
              size="sm"
              variant="outline"
              startIcon={<IconPlus />}
              onClick={() =>
                updateDraft({
                  events: [
                    ...draft.events,
                    {
                      id: v4(),
                      eventName: '',
                      fieldNames: [],
                      responsibleKey: null,
                      integrationName: '',
                    },
                  ],
                })
              }
            >{t`Add event`}</Button>
          </div>
        </StyledFields>
      </Section.Root>

      <StyledFields>
        <Select
          dropdownId="view-contract-responsible"
          label={t`Who keeps the view up to date?`}
          fullWidth
          withSearchInput
          emptyOption={{
            label: t`Choose an agent, skill or workflow`,
            value: '',
          }}
          value={draft.responsibleKey ?? ''}
          options={buildViewContractResponsibleSelectOptions({
            options: selectableResponsibleOptions,
            knownResponsibles: responsibleOptions,
            selectedKey: draft.responsibleKey,
          })}
          onChange={(value) =>
            updateDraft({
              responsibleKey: isNonEmptyString(value) ? value : null,
            })
          }
        />
        <Select
          dropdownId="view-contract-owner"
          label={t`Who answers for it?`}
          fullWidth
          withSearchInput
          emptyOption={{ label: t`Choose a member`, value: '' }}
          value={owner?.id ?? ''}
          options={members.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={(value) =>
            updateDraft({
              ownerWorkspaceMemberId: isNonEmptyString(value) ? value : null,
            })
          }
        />
        <StyledRow>
          <SettingsTextInput
            instanceId="view-contract-freshness"
            label={t`Days without changes before it is outdated`}
            type="number"
            min={1}
            value={draft.expectedFreshnessDays}
            onChange={(expectedFreshnessDays) =>
              updateDraft({ expectedFreshnessDays })
            }
            fullWidth
          />
          <SettingsTextInput
            instanceId="view-contract-expiry"
            label={t`Expires on (optional)`}
            hint={t`The view is shared until this date, included, and stops being shared with the team the day after. Its owner gets a task three days before.`}
            type="date"
            value={draft.expiresOn}
            onChange={(expiresOn) => updateDraft({ expiresOn })}
            fullWidth
          />
        </StyledRow>
      </StyledFields>

      <ViewContractTriggerCheckCallout
        triggerCheck={triggerCheck}
        ownerName={owner?.name}
      />
      {isDefined(saveErrorMessage) && (
        <Callout
          role="alert"
          status="error"
          fullWidth
          icon={<IconAlertTriangle size={16} aria-hidden="true" />}
          title={
            shouldPublish
              ? t`The view was not shared`
              : t`The contract was not saved`
          }
          description={saveErrorMessage}
        />
      )}
      <StyledFooter>
        <StyledMissingItems id={missingItemsId}>
          {missingItems.length > 0 && t`Still missing: ${missingItemsText}`}
        </StyledMissingItems>
        <Button variant="outline" onClick={onCancel}>{t`Cancel`}</Button>
        <Button
          variant="solid"
          color="accent"
          disabled={isSaveDisabled}
          aria-describedby={missingItemsId}
          onClick={() =>
            onSave(buildViewContractInput(draft, objectNameSingular))
          }
        >
          {shouldPublish ? t`Share with the team` : t`Save contract`}
        </Button>
      </StyledFooter>
    </StyledForm>
  );
};
