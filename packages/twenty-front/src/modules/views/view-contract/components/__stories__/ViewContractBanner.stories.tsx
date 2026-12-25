import { type Meta, type StoryObj } from '@storybook/react-vite';
import { graphql, HttpResponse } from 'msw';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ComponentDecorator } from 'twenty-ui/testing';

import { ViewContractBannerContent } from '@/views/view-contract/components/ViewContractBannerContent';
import { RootDecorator } from '~/testing/decorators/RootDecorator';

const meta: Meta<typeof ViewContractBannerContent> = {
  title: 'Modules/Views/ViewContract/ViewContractBanner',
  component: ViewContractBannerContent,
  decorators: [RootDecorator, ComponentDecorator],
};

export default meta;
type Story = StoryObj<typeof ViewContractBannerContent>;

const buildBannerHandler = ({
  status,
  missingEventNames = [],
  isOwnedByCurrentMember = false,
}: {
  status: string;
  missingEventNames?: string[];
  isOwnedByCurrentMember?: boolean;
}) =>
  graphql.query('ViewContractBanner', () =>
    HttpResponse.json({
      data: {
        viewContractBanner: {
          __typename: 'ViewContractBanner',
          status,
          daysWithoutDataChanges: 9,
          missingEventNames,
          ownerName: 'Tim Apple',
          isOwnedByCurrentMember,
          statusKey: status,
        },
      },
    }),
  );

export const Stale: Story = {
  args: { viewId: 'stale-view-id' },
  parameters: {
    msw: { handlers: [buildBannerHandler({ status: 'STALE' })] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText('This view has not been updated for 9 days');
    await userEvent.click(canvas.getByRole('button', { name: 'Hide' }));
    await waitFor(() =>
      expect(canvas.queryByRole('status')).not.toBeInTheDocument(),
    );
    localStorage.removeItem('viewContractBannerDismissalsState');
  },
};

export const Incomplete: Story = {
  args: { viewId: 'incomplete-view-id' },
  parameters: {
    msw: {
      handlers: [
        buildBannerHandler({
          status: 'INCOMPLETE',
          missingEventNames: ['proposal sent'],
          isOwnedByCurrentMember: true,
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText('No active trigger when: proposal sent');
    // The mock member owns the view but lacks VIEWS, which the form needs
    await expect(
      canvas.queryByRole('button', { name: 'View contract' }),
    ).not.toBeInTheDocument();
  },
};
