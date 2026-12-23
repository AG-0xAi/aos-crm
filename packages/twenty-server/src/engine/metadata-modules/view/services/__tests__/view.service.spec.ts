import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

describe('ViewService.saveContractOfCreatedView', () => {
  it('should remove the created view and rethrow when its contract cannot be stored', async () => {
    const service = new ViewService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        validateAndUpsert: jest.fn().mockRejectedValue(new Error('no task')),
      } as never,
      {} as never,
    );
    const destroyOne = jest
      .spyOn(service, 'destroyOne')
      .mockResolvedValue({} as never);

    await expect(
      service.saveContractOfCreatedView({
        viewId: 'view-id',
        contract: {} as ViewContractInput,
        workspaceId: 'workspace-id',
      }),
    ).rejects.toThrow('no task');
    expect(destroyOne).toHaveBeenCalledWith({
      destroyViewInput: { id: 'view-id' },
      workspaceId: 'workspace-id',
    });
  });
});
