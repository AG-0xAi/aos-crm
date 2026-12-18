import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { Card } from 'twenty-ui/primitives/surfaces';
import { themeCssVariables } from 'twenty-ui/theme';

const StyledFooter = styled.div`
  background: ${themeCssVariables.background.secondary};
  border-top: 1px solid ${themeCssVariables.border.color.medium};
`;

type SettingsDiscoveryHeroCardProps = {
  footer: ReactNode;
};

export const SettingsDiscoveryHeroCard = ({
  footer,
}: SettingsDiscoveryHeroCardProps) => (
  <Card.Root>
    <StyledFooter>{footer}</StyledFooter>
  </Card.Root>
);
