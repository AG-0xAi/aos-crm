import { type ViewContractFieldSource } from '~/generated-metadata/graphql';

export type ViewContractFieldSourceDraft = {
  fieldName: string;
  source: ViewContractFieldSource | null;
  note?: string;
};

export type ViewContractEventDraft = {
  id: string;
  eventName: string;
  fieldNames: string[];
  responsibleKey: string | null;
  integrationName: string;
};

export type ViewContractDraft = {
  purpose: string;
  filterDescription: string;
  fieldSources: ViewContractFieldSourceDraft[];
  events: ViewContractEventDraft[];
  responsibleKey: string | null;
  ownerWorkspaceMemberId: string | null;
  expectedFreshnessDays: string;
  expiresOn: string;
};
