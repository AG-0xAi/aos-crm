import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

// LEAN-DEBT: kept in the browser, so hiding the banner does not follow the
// member to another device. Move it to the user key-value store if asked.
export const viewContractBannerDismissalsState = createAtomState<
  Record<string, string>
>({
  key: 'viewContractBannerDismissalsState',
  defaultValue: {},
  useLocalStorage: true,
  localStorageOptions: { getOnInit: true },
});
