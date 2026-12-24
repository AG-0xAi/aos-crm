import { FormMultiSelectFieldInput } from '@/object-record/record-field/ui/form-types/components/FormMultiSelectFieldInput';
import { Select } from '@/ui/input/components/Select';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY } from '@/views/view-contract/constants/ViewContractIntegrationResponsibleKey';
import { type ViewContractEventDraft } from '@/views/view-contract/types/ViewContractDraft';
import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { isArray, isNonEmptyString } from '@sniptt/guards';
import { useState } from 'react';
import { LightIconButton } from 'twenty-ui/components/input';
import { IconTrash } from 'twenty-ui/icon';
import { type SelectOption } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme';

const OTHER_EVENT = 'OTHER';

const StyledCard = styled.div`
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[3]};
`;

const StyledHeader = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  font-weight: ${themeCssVariables.font.weight.medium};
  justify-content: space-between;
`;

type ViewContractEventCardProps = {
  event: ViewContractEventDraft;
  eventNumber: number;
  objectNameSingular: string;
  fieldOptions: SelectOption<string>[];
  triggerOptions: SelectOption<string>[];
  onChange: (event: ViewContractEventDraft) => void;
  onRemove: () => void;
};

export const ViewContractEventCard = ({
  event,
  eventNumber,
  objectNameSingular,
  fieldOptions,
  triggerOptions,
  onChange,
  onRemove,
}: ViewContractEventCardProps) => {
  const { t } = useLingui();

  const recordEventOptions: SelectOption<string>[] = [
    { label: t`A record is created`, value: `${objectNameSingular}.created` },
    { label: t`A record is updated`, value: `${objectNameSingular}.updated` },
    {
      label: t`A record is created or updated`,
      value: `${objectNameSingular}.upserted`,
    },
    { label: t`A record is deleted`, value: `${objectNameSingular}.deleted` },
  ];
  const isRecordEvent = recordEventOptions.some(
    ({ value }) => value === event.eventName,
  );
  const [isOtherEvent, setIsOtherEvent] = useState(
    isNonEmptyString(event.eventName) && !isRecordEvent,
  );

  return (
    <StyledCard role="group" aria-label={t`Event ${eventNumber}`}>
      <StyledHeader>
        {t`Event ${eventNumber}`}
        <LightIconButton
          emphasis="subtle"
          aria-label={t`Remove event ${eventNumber}`}
          onClick={onRemove}
        >
          <IconTrash />
        </LightIconButton>
      </StyledHeader>
      <Select
        dropdownId={`view-contract-event-name-${event.id}`}
        label={t`What happens`}
        fullWidth
        emptyOption={{ label: t`Choose an event`, value: '' }}
        value={isOtherEvent ? OTHER_EVENT : event.eventName}
        options={[
          ...recordEventOptions,
          { label: t`Something else`, value: OTHER_EVENT },
        ]}
        onChange={(value) => {
          setIsOtherEvent(value === OTHER_EVENT);
          onChange({ ...event, eventName: value === OTHER_EVENT ? '' : value });
        }}
      />
      {isOtherEvent && (
        <SettingsTextInput
          instanceId={`view-contract-event-other-${event.id}`}
          label={t`Name of the event`}
          placeholder={t`Proposal sent`}
          value={event.eventName}
          onChange={(eventName) => onChange({ ...event, eventName })}
          fullWidth
        />
      )}
      <FormMultiSelectFieldInput
        label={t`Fields it writes`}
        placeholder={t`Choose fields`}
        defaultValue={event.fieldNames}
        options={fieldOptions}
        onChange={(fieldNames) =>
          onChange({
            ...event,
            fieldNames: isArray(fieldNames) ? fieldNames : [],
          })
        }
      />
      <Select
        dropdownId={`view-contract-event-trigger-${event.id}`}
        label={t`Who reacts to it`}
        fullWidth
        withSearchInput
        emptyOption={{ label: t`Not chosen`, value: '' }}
        value={event.responsibleKey ?? ''}
        options={triggerOptions}
        onChange={(value) =>
          onChange({
            ...event,
            responsibleKey: isNonEmptyString(value) ? value : null,
          })
        }
      />
      {event.responsibleKey === VIEW_CONTRACT_INTEGRATION_RESPONSIBLE_KEY && (
        <SettingsTextInput
          instanceId={`view-contract-event-integration-${event.id}`}
          label={t`Name of the integration`}
          value={event.integrationName}
          onChange={(integrationName) =>
            onChange({ ...event, integrationName })
          }
          fullWidth
        />
      )}
    </StyledCard>
  );
};
