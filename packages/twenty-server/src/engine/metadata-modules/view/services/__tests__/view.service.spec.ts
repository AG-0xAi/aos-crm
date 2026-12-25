import { Logger } from '@nestjs/common';

import { ViewVisibility } from 'twenty-shared/types';

import { ViewService } from 'src/engine/metadata-modules/view/services/view.service';
import { type ViewContractInput } from 'src/engine/metadata-modules/view/types/view-contract-input.type';

const target = {
  viewId: 'view-id',
  contract: {} as ViewContractInput,
  workspaceId: 'workspace-id',
};

const setUp = () => {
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

  return {
    service,
    destroyOne: jest
      .spyOn(service, 'destroyOne')
      .mockResolvedValue({} as never),
    updateOne: jest.spyOn(service, 'updateOne').mockResolvedValue({} as never),
    logError: jest.spyOn(Logger.prototype, 'error').mockImplementation(),
  };
};

describe('ViewService, when the contract cannot be stored', () => {
  afterEach(() => jest.restoreAllMocks());

  it('should remove the created view and rethrow', async () => {
    const { service, destroyOne, logError } = setUp();

    await expect(service.saveContractOfCreatedView(target)).rejects.toThrow(
      'no task',
    );
    expect(destroyOne).toHaveBeenCalledWith({
      destroyViewInput: { id: 'view-id' },
      workspaceId: 'workspace-id',
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('should give the published view its previous visibility back and rethrow', async () => {
    const { service, updateOne, destroyOne } = setUp();

    await expect(
      service.saveContractOfPublishedView({
        ...target,
        previousVisibility: ViewVisibility.UNLISTED,
      }),
    ).rejects.toThrow('no task');
    expect(updateOne).toHaveBeenCalledWith({
      updateViewInput: { id: 'view-id', visibility: ViewVisibility.UNLISTED },
      workspaceId: 'workspace-id',
    });
    expect(destroyOne).not.toHaveBeenCalled();
  });

  it('should log and rethrow the contract error when undoing fails too', async () => {
    const { service, destroyOne, logError } = setUp();

    destroyOne.mockRejectedValue(new Error('no cleanup'));

    await expect(service.saveContractOfCreatedView(target)).rejects.toThrow(
      'no task',
    );
    expect(logError).toHaveBeenCalledWith(
      expect.stringMatching(/no task.*no cleanup/),
      expect.any(String),
    );
  });
});
