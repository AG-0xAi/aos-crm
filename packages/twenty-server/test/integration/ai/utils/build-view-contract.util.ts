import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

// A contract every seeded workspace accepts: Tim and the view-building skill
// exist in both. Overrides change one item at a time.
export const buildViewContract = ({
  objectNameSingular = 'opportunity',
  ...overrides
}: {
  objectNameSingular?: string;
} & Record<string, unknown> = {}) => ({
  purpose: 'Integration test view',
  universe: { objectNameSingular, filterDescription: 'every record' },
  fieldSources: [{ fieldName: 'name', source: 'MANUAL' }],
  events: [] as object[],
  responsible: { type: 'SKILL', reference: 'view-building' },
  ownerWorkspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.TIM,
  ...overrides,
});
