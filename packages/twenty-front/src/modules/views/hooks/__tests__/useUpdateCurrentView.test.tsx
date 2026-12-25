import { act, renderHook, waitFor } from '@testing-library/react';
import { GraphQLError } from 'graphql';
import { PermissionFlagType } from 'twenty-shared/constants';

import { currentUserWorkspaceState } from '@/auth/states/currentUserWorkspaceState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useUpdateCurrentView } from '@/views/hooks/useUpdateCurrentView';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import { UpdateViewDocument } from '~/generated-metadata/graphql';
import { getJestMetadataAndApolloMocksAndCommandMenuWrapper } from '~/testing/jest/getJestMetadataAndApolloMocksAndCommandMenuWrapper';
import { mockedUserData } from '~/testing/mock-data/users';
import { mockedViews } from '~/testing/mock-data/generated/metadata/views/mock-views-data';
import { getMockObjectMetadataItemOrThrow } from '~/testing/utils/getMockObjectMetadataItemOrThrow';
import { setTestViewsInMetadataStore } from '~/testing/utils/setTestViewsInMetadataStore';

const companyId = getMockObjectMetadataItemOrThrow('company').id;
const view = mockedViews.filter(
  ({ objectMetadataId }) => objectMetadataId === companyId,
)[0];

describe('useUpdateCurrentView', () => {
  it('opens the contract form to share the view when the server asks for a contract', async () => {
    const { result } = renderHook(
      () => ({
        ...useUpdateCurrentView(),
        dialog: useAtomStateValue(viewContractDialogState),
      }),
      {
        wrapper: getJestMetadataAndApolloMocksAndCommandMenuWrapper({
          apolloMocks: [
            {
              request: {
                query: UpdateViewDocument,
                variables: { id: view.id, input: { name: 'Renamed' } },
              },
              result: {
                errors: [
                  new GraphQLError('Refused', {
                    extensions: { subCode: 'VIEW_CONTRACT_REQUIRED' },
                  }),
                ],
              },
            },
          ],
          componentInstanceId: 'instance-id',
          contextStoreCurrentObjectMetadataNameSingular: 'company',
          contextStoreCurrentViewId: view.id,
          onInitializeJotaiStore: (store) => {
            setTestViewsInMetadataStore(store, [view]);
            store.set(currentUserWorkspaceState.atom, {
              ...mockedUserData.currentUserWorkspace,
              permissionFlags: [PermissionFlagType.VIEWS],
            });
          },
        }),
      },
    );

    await act(() =>
      expect(
        result.current.updateCurrentView({ name: 'Renamed' }),
      ).rejects.toThrow('Refused'),
    );

    await waitFor(() =>
      expect(result.current.dialog).toEqual({
        viewId: view.id,
        shouldPublish: true,
      }),
    );
  });
});
