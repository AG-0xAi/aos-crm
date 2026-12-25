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

const buildService = (
  visibleWorkflowIds: string[] = ['system-workflow', 'workflow'],
) => {
  const coreWorkflowRepository = {
    find: jest.fn().mockResolvedValue(visibleWorkflowIds.map((id) => ({ id }))),
  };

  const service = new ViewContractResponsibleOptionService(
    {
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
    } as never,
    coreWorkflowRepository as never,
  );

  return { service, coreWorkflowRepository };
};

const findOptions = () => buildService().service.findOptions('workspace-id');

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

  it('leaves out a workflow the table does not show to the caller, whatever the cache holds', async () => {
    const { service, coreWorkflowRepository } = buildService([
      'system-workflow',
    ]);

    const options = await service.findOptions(
      'workspace-id',
      'user-workspace-id',
    );

    expect(options.map(({ id }) => id)).not.toContain('workflow');
    expect(options.map(({ id }) => id)).toContain('system-workflow');
    expect(coreWorkflowRepository.find).toHaveBeenCalledWith('workspace-id', {
      where: expect.arrayContaining([
        expect.objectContaining({
          createdByUserWorkspaceId: 'user-workspace-id',
        }),
      ]),
      select: { id: true },
    });
  });

  it('asks the table only for shared and ownerless workflows when there is no member, as with an API key', async () => {
    const { service, coreWorkflowRepository } = buildService();

    await service.findOptions('workspace-id', undefined);

    const [, { where }] = coreWorkflowRepository.find.mock.calls[0];

    expect(where).toHaveLength(2);
    expect(where).toEqual([
      expect.objectContaining({ visibility: 'WORKSPACE' }),
      expect.not.objectContaining({ visibility: 'WORKSPACE' }),
    ]);
  });
});
