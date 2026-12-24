import { ViewContractResponsibleOptionService } from 'src/engine/metadata-modules/view/services/view-contract-responsible-option.service';

const toMaps = (entities: { id: string }[]) => ({
  byUniversalIdentifier: Object.fromEntries(
    entities.map((entity) => [entity.id, entity]),
  ),
});

const buildAgent = (id: string, overrides: object = {}) => ({
  id,
  name: id,
  label: id,
  isSystem: false,
  deletedAt: null,
  triggers: [],
  ...overrides,
});

const findOptions = () =>
  new ViewContractResponsibleOptionService({
    getOrRecompute: jest.fn().mockResolvedValue({
      flatAgentMaps: toMaps([
        buildAgent('a-system-agent', { isSystem: true }),
        buildAgent('sales-agent'),
        buildAgent('deleted-agent', { deletedAt: '2026-01-01' }),
      ]),
      flatSkillMaps: toMaps([
        { id: 'inactive-skill', name: 's', label: 'S', isActive: false },
        { id: 'active-skill', name: 's', label: 'S', isActive: true },
      ] as never),
      flatWorkflowMaps: toMaps([
        { id: 'system-workflow', name: 'Follow up', isSystem: true },
        { id: 'workflow', name: 'Follow up', isSystem: false },
      ] as never),
      workflowAutomatedTriggerMaps: { byWorkflowId: {} },
    }),
  } as never).findOptions('workspace-id');

describe('ViewContractResponsibleOptionService', () => {
  it('names what the server accepts as responsible and says what cannot be chosen, choices first', async () => {
    const options = await findOptions();

    expect(options.map(({ id, isSelectable }) => [id, isSelectable])).toEqual([
      ['workflow', true],
      ['active-skill', true],
      ['sales-agent', true],
      ['a-system-agent', false],
      ['system-workflow', false],
      ['inactive-skill', false],
    ]);
  });
});
