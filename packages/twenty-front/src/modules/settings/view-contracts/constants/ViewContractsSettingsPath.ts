import { type SettingsPath } from 'twenty-shared/types';

// LEAN-DEBT: not in the SettingsPath enum, which lives in twenty-shared, out of
// the scope of CRM-069. Upgrade path: add SettingsPath.ViewContracts there.
export const VIEW_CONTRACTS_SETTINGS_PATH = 'view-contracts' as SettingsPath;
