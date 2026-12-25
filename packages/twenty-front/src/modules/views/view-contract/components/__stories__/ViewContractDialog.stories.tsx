import { type Meta, type StoryObj } from '@storybook/react-vite';
import { graphql, HttpResponse } from 'msw';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from 'twenty-ui/primitives/input';
import { ComponentDecorator } from 'twenty-ui/testing';

import { ViewContractDialog } from '@/views/view-contract/components/ViewContractDialog';
import { useOpenViewContractDialog } from '@/views/view-contract/hooks/useOpenViewContractDialog';
import { RootDecorator } from '~/testing/decorators/RootDecorator';
import { ToastDecorator } from '~/testing/decorators/ToastDecorator';

const ViewContractDialogExample = () => {
  const { openViewContractDialog } = useOpenViewContractDialog();

  return (
    <>
      <Button onClick={() => openViewContractDialog({ viewId: 'view-id' })}>
        Open contract
      </Button>
      <ViewContractDialog />
    </>
  );
};

const meta: Meta<typeof ViewContractDialogExample> = {
  title: 'Modules/Views/ViewContract/ViewContractDialog',
  component: ViewContractDialogExample,
  decorators: [ToastDecorator, RootDecorator, ComponentDecorator],
};

export default meta;
type Story = StoryObj<typeof ViewContractDialogExample>;

export const LoadErrorCanBeClosed: Story = {
  parameters: {
    msw: {
      handlers: [
        graphql.query('ViewContractForm', () =>
          HttpResponse.json({ errors: [{ message: 'offline' }] }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(body.getByRole('button', { name: 'Open contract' }));

    const dialog = await body.findByRole('dialog', { name: 'View contract' });

    await within(dialog).findByRole('alert', undefined, { timeout: 5000 });
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Close' }),
    );
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};

export const EscapeReturnsFocusToTheOpener: Story = {
  parameters: LoadErrorCanBeClosed.parameters,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const opener = body.getByRole('button', { name: 'Open contract' });

    await userEvent.click(opener);

    const dialog = await body.findByRole('dialog', { name: 'View contract' });

    await waitFor(() =>
      expect(dialog).toContainElement(
        dialog.ownerDocument.activeElement as HTMLElement,
      ),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  },
};
