import { type MockedResponse } from '@apollo/client/testing';
import { act, renderHook, waitFor } from '@testing-library/react';
import { GraphQLError } from 'graphql';

import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { usePerformViewApiUpdate } from '@/views/hooks/internal/usePerformViewApiUpdate';
import { viewsSelector } from '@/views/states/selectors/viewsSelector';
import { useSaveViewContract } from '@/views/view-contract/hooks/useSaveViewContract';
import { viewContractDialogState } from '@/views/view-contract/states/viewContractDialogState';
import {
  SetViewContractDocument,
  UpdateViewDocument,
  ViewContractStatus,
  ViewVisibility,
} from '~/generated-metadata/graphql';
import { getJestMetadataAndApolloMocksWrapper } from '~/testing/jest/getJestMetadataAndApolloMocksWrapper';
import { mockedViews } from '~/testing/mock-data/generated/metadata/views/mock-views-data';
import { setTestViewsInMetadataStore } from '~/testing/utils/setTestViewsInMetadataStore';

const personalView = {
  ...mockedViews[0],
  visibility: ViewVisibility.UNLISTED,
};
const contract = { purpose: 'Chase proposals' };

const savedContractData = {
  setViewContract: {
    __typename: 'SetViewContractResult' as const,
    contract: {
      __typename: 'ViewContract' as const,
      viewId: personalView.id,
      status: ViewContractStatus.INCOMPLETE,
      purpose: contract.purpose,
      universe: null,
      fieldSources: [],
      events: [],
      responsible: null,
      ownerWorkspaceMemberId: null,
      expectedFreshnessDays: 7,
      expiresOn: null,
      lastDataChangeAt: null,
      lastReviewedAt: null,
    },
    missingTriggers: ['proposal sent'],
  },
};

const buildError = (subCode: string) => ({
  result: {
    errors: [
      new GraphQLError('Refused', {
        extensions: { subCode, userFriendlyMessage: 'Refused by the server' },
      }),
    ],
  },
});

const buildWrapper = (mocks: MockedResponse[], view = personalView) =>
  getJestMetadataAndApolloMocksWrapper({
    apolloMocks: mocks,
    onInitializeJotaiStore: (store) =>
      setTestViewsInMetadataStore(store, [view]),
  });

const renderSave = (outcome: Omit<MockedResponse, 'request'>) => {
  const onSaved = jest.fn();
  const { result } = renderHook(
    () => ({
      ...useSaveViewContract({
        viewId: personalView.id,
        shouldPublish: true,
        onSaved,
      }),
      visibility: useAtomStateValue(viewsSelector).find(
        ({ id }) => id === personalView.id,
      )?.visibility,
    }),
    {
      wrapper: buildWrapper([
        {
          request: {
            query: SetViewContractDocument,
            variables: {
              viewId: personalView.id,
              contract,
              shouldPublish: true,
            },
          },
          ...outcome,
        },
      ]),
    },
  );

  return { result, onSaved };
};

describe('useSaveViewContract', () => {
  it('shows the view as shared once the server has saved it', async () => {
    const { result, onSaved } = renderSave({
      result: { data: savedContractData },
    });

    expect(result.current.visibility).toBe(ViewVisibility.UNLISTED);

    await act(() => result.current.saveViewContract(contract));

    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.visibility).toBe(ViewVisibility.WORKSPACE);
    expect(result.current.saveErrorMessage).toBeUndefined();
  });

  it('keeps the view personal and the form open when the server refuses', async () => {
    const { result, onSaved } = renderSave(buildError('INVALID_VIEW_DATA'));

    await act(() => result.current.saveViewContract(contract));

    expect(result.current.saveErrorMessage).toBe('Refused by the server');
    expect(result.current.visibility).toBe(ViewVisibility.UNLISTED);
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('saving a contract without a GraphQL answer', () => {
  it.each([
    {
      error: new TypeError('Failed to fetch'),
      message:
        'Could not reach the server. Check your connection and try again.',
    },
    {
      error: new Error('Response not successful: Received status code 500'),
      message: 'Response not successful: Received status code 500',
    },
  ])('shows "$message"', async ({ error, message }) => {
    const { result, onSaved } = renderSave({ error });

    await act(() => result.current.saveViewContract(contract));

    expect(result.current.saveErrorMessage).toBe(message);
    expect(result.current.visibility).toBe(ViewVisibility.UNLISTED);
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('editing a team view without a contract', () => {
  it('saves the edit without opening the contract form', async () => {
    const variables = { id: personalView.id, input: { name: 'Renamed' } };
    const { result } = renderHook(
      () => ({
        ...usePerformViewApiUpdate(),
        dialog: useAtomStateValue(viewContractDialogState),
      }),
      {
        wrapper: buildWrapper([
          {
            request: { query: UpdateViewDocument, variables },
            result: {
              data: { updateView: { ...personalView, ...variables.input } },
            },
          },
        ]),
      },
    );

    let outcome;

    await act(async () => {
      outcome = await result.current.performViewApiUpdate(variables);
    });

    expect(outcome).toMatchObject({ status: 'successful' });
    expect(result.current.dialog).toBeNull();
  });

  it.each([
    {
      subCode: 'VIEW_CONTRACT_REQUIRED',
      dialog: { viewId: personalView.id, shouldPublish: true },
    },
    { subCode: 'INVALID_VIEW_DATA', dialog: null },
  ])(
    'leaves the contract form as $dialog after $subCode',
    async ({ subCode, dialog }) => {
      const variables = { id: personalView.id, input: { name: 'Renamed' } };
      const { result } = renderHook(
        () => ({
          ...usePerformViewApiUpdate(),
          dialog: useAtomStateValue(viewContractDialogState),
        }),
        {
          wrapper: buildWrapper([
            {
              request: { query: UpdateViewDocument, variables },
              ...buildError(subCode),
            },
          ]),
        },
      );

      await act(async () => {
        await result.current.performViewApiUpdate(variables);
      });

      await waitFor(() => expect(result.current.dialog).toEqual(dialog));
    },
  );

  it('publishes the view with its contract when a stale client renames one that another session made personal', async () => {
    const staleTeamView = {
      ...personalView,
      visibility: ViewVisibility.WORKSPACE,
    };
    const variables = {
      id: staleTeamView.id,
      input: { name: 'Renamed', visibility: ViewVisibility.WORKSPACE },
    };
    const publish = jest.fn(() => ({ data: savedContractData }));
    const onSaved = jest.fn();
    const { result } = renderHook(
      () => {
        const viewContractDialog = useAtomStateValue(viewContractDialogState);

        return {
          ...usePerformViewApiUpdate(),
          ...useSaveViewContract({
            viewId: viewContractDialog?.viewId ?? '',
            shouldPublish: viewContractDialog?.shouldPublish ?? false,
            onSaved,
          }),
          dialog: viewContractDialog,
        };
      },
      {
        wrapper: buildWrapper(
          [
            {
              request: { query: UpdateViewDocument, variables },
              ...buildError('VIEW_CONTRACT_REQUIRED'),
            },
            {
              request: {
                query: SetViewContractDocument,
                variables: {
                  viewId: staleTeamView.id,
                  contract,
                  shouldPublish: true,
                },
              },
              result: publish,
            },
          ],
          staleTeamView,
        ),
      },
    );

    await act(async () => {
      await result.current.performViewApiUpdate(variables);
    });
    await waitFor(() => expect(result.current.dialog).not.toBeNull());
    await act(() => result.current.saveViewContract(contract));

    expect(publish).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
