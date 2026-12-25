import { createConfigVariable } from 'test/integration/twenty-config/utils/create-config-variable.util';
import { deleteConfigVariable } from 'test/integration/twenty-config/utils/delete-config-variable.util';

// For suites whose fixtures are team views made with createView, in GraphQL or
// REST, which takes no contract. Every other suite runs with the default.
export const allowTeamViewsWithoutContract = () => {
  beforeAll(() =>
    createConfigVariable({
      input: { key: 'VIEW_CONTRACT_ENFORCED_IN_UI', value: false },
    }),
  );

  afterAll(() =>
    deleteConfigVariable({ input: { key: 'VIEW_CONTRACT_ENFORCED_IN_UI' } }),
  );
};
