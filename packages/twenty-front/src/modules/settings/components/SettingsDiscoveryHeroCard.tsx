import { type ReactNode } from 'react';
import { Card } from 'twenty-ui/primitives/surfaces';

type SettingsDiscoveryHeroCardProps = {
  footer: ReactNode;
};

export const SettingsDiscoveryHeroCard = ({
  footer,
}: SettingsDiscoveryHeroCardProps) => <Card.Root>{footer}</Card.Root>;
