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

const buildContractHandler = (viewId: string, status: string) =>
  graphql.query('ViewContractBanner', () =>
    HttpResponse.json({
      data: {
        viewContract: {
          __typename: 'ViewContract',
          viewId,
          status,
          statusChangedAt: new Date().toISOString(),
          events: [
            {
              __typename: 'ViewContractEvent',
              eventName: 'proposal sent',
              fieldNames: ['stage'],
              responsible: null,
            },
          ],
          ownerWorkspaceMemberId: null,
          lastDataChangeAt: new Date(
            Date.now() - 9 * 24 * 60 * 60 * 1000 - 60000,
          ).toISOString(),
        },
      },
    }),
  );

export const Stale: Story = {
  args: { viewId: 'stale-view-id' },
  parameters: {
    msw: { handlers: [buildContractHandler('stale-view-id', 'STALE')] },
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
        buildContractHandler('incomplete-view-id', 'INCOMPLETE'),
        graphql.query('ViewContractMissingTriggers', () =>
          HttpResponse.json({
            data: { viewContractMissingTriggers: ['proposal sent'] },
          }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText('Missing events: proposal sent');
    await expect(
      canvas.getByRole('button', { name: 'View contract' }),
    ).toBeVisible();
  },
};
