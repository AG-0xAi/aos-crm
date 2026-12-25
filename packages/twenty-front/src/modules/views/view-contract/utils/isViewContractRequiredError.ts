import { CombinedGraphQLErrors } from '@apollo/client/errors';

export const isViewContractRequiredError = (error: unknown): boolean =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(
    ({ extensions }) => extensions?.subCode === 'VIEW_CONTRACT_REQUIRED',
  );
