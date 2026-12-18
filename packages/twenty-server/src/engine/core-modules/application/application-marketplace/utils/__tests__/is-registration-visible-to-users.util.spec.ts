import { isRegistrationVisibleToUsers } from 'src/engine/core-modules/application/application-marketplace/utils/is-registration-visible-to-users.util';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

describe('isRegistrationVisibleToUsers', () => {
  it('hides an NPM registration the operator did not list', () => {
    expect(
      isRegistrationVisibleToUsers({
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
      }),
    ).toBe(false);
  });

  it('hides an unlisted NPM registration even with a logo, vetted and an owner', () => {
    expect(
      isRegistrationVisibleToUsers({
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: false,
        logoFileId: 'logo-file-id',
        isVetted: true,
        ownerWorkspaceId: 'owner-workspace-id',
      } as never),
    ).toBe(false);
  });

  it('shows an NPM registration the operator listed on purpose', () => {
    expect(
      isRegistrationVisibleToUsers({
        sourceType: ApplicationRegistrationSourceType.NPM,
        isListed: true,
      }),
    ).toBe(true);
  });

  it.each([true, false])(
    'shows a TARBALL registration (isListed=%s) so Finanzas stays reachable',
    (isListed) => {
      expect(
        isRegistrationVisibleToUsers({
          sourceType: ApplicationRegistrationSourceType.TARBALL,
          isListed,
        }),
      ).toBe(true);
    },
  );
});
