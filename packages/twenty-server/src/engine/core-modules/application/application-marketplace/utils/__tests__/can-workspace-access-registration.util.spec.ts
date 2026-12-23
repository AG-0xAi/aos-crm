import { canWorkspaceAccessRegistration } from 'src/engine/core-modules/application/application-marketplace/utils/can-workspace-access-registration.util';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const WORKSPACE_A = 'workspace-a';
const WORKSPACE_B = 'workspace-b';

const tarball = {
  sourceType: ApplicationRegistrationSourceType.TARBALL,
  isListed: false,
};

const npm = (isListed: boolean) => ({
  sourceType: ApplicationRegistrationSourceType.NPM,
  isListed,
});

describe('canWorkspaceAccessRegistration', () => {
  describe.each([
    ['ALL', ApplicationRegistrationAvailability.ALL, true, true, true],
    ['GRANTED', ApplicationRegistrationAvailability.GRANTED, true, false, true],
    ['NONE', ApplicationRegistrationAvailability.NONE, false, false, true],
  ])(
    '%s',
    (_label, availability, whenGranted, whenNotGranted, whenInstalled) => {
      it('decides for a workspace holding a grant', () => {
        expect(
          canWorkspaceAccessRegistration({
            registration: tarball,
            availability: availability,
            workspaceId: WORKSPACE_A,
            grantedWorkspaceIds: [WORKSPACE_A],
          }),
        ).toBe(whenGranted);
      });

      it('decides for a workspace without a grant', () => {
        expect(
          canWorkspaceAccessRegistration({
            registration: tarball,
            availability: availability,
            workspaceId: WORKSPACE_B,
            grantedWorkspaceIds: [WORKSPACE_A],
          }),
        ).toBe(whenNotGranted);
      });

      it('keeps an app already installed in the workspace', () => {
        expect(
          canWorkspaceAccessRegistration({
            registration: tarball,
            availability: availability,
            workspaceId: WORKSPACE_B,
            isInstalled: true,
          }),
        ).toBe(whenInstalled);
      });
    },
  );

  it('shows the public caller only ALL apps, even one with a grant elsewhere', () => {
    expect(
      canWorkspaceAccessRegistration({
        registration: tarball,
        availability: ApplicationRegistrationAvailability.ALL,
      }),
    ).toBe(true);
    expect(
      canWorkspaceAccessRegistration({
        registration: tarball,
        availability: ApplicationRegistrationAvailability.GRANTED,
        grantedWorkspaceIds: [WORKSPACE_A],
      }),
    ).toBe(false);
    expect(
      canWorkspaceAccessRegistration({
        registration: tarball,
        availability: ApplicationRegistrationAvailability.NONE,
        isInstalled: true,
      }),
    ).toBe(false);
  });

  describe('with no access row', () => {
    it('reads a listed registration as ALL', () => {
      const registration = { ...tarball, isListed: true };

      expect(canWorkspaceAccessRegistration({ registration })).toBe(true);
      expect(
        canWorkspaceAccessRegistration({
          registration,
          workspaceId: WORKSPACE_A,
        }),
      ).toBe(true);
    });

    it('reads an unlisted registration as NONE', () => {
      expect(canWorkspaceAccessRegistration({ registration: tarball })).toBe(
        false,
      );
      expect(
        canWorkspaceAccessRegistration({
          registration: tarball,
          workspaceId: WORKSPACE_A,
          grantedWorkspaceIds: [WORKSPACE_A],
        }),
      ).toBe(false);
      expect(
        canWorkspaceAccessRegistration({
          registration: tarball,
          workspaceId: WORKSPACE_A,
          isInstalled: true,
        }),
      ).toBe(true);
    });

    it('hides an unlisted NPM registration', () => {
      expect(
        canWorkspaceAccessRegistration({
          registration: npm(false),
          workspaceId: WORKSPACE_A,
        }),
      ).toBe(false);
    });
  });

  describe('a listed registration with an access row', () => {
    const registration = { ...tarball, isListed: true };

    it('is hidden by a NONE row', () => {
      expect(
        canWorkspaceAccessRegistration({
          registration,
          availability: ApplicationRegistrationAvailability.NONE,
          workspaceId: WORKSPACE_A,
        }),
      ).toBe(false);
    });

    it('is shown only to granted workspaces by a GRANTED row', () => {
      const args = {
        registration,
        availability: ApplicationRegistrationAvailability.GRANTED,
        grantedWorkspaceIds: [WORKSPACE_A],
      };

      expect(
        canWorkspaceAccessRegistration({ ...args, workspaceId: WORKSPACE_A }),
      ).toBe(true);
      expect(
        canWorkspaceAccessRegistration({ ...args, workspaceId: WORKSPACE_B }),
      ).toBe(false);
    });
  });

  it('ignores a grant on a registration that is not GRANTED', () => {
    expect(
      canWorkspaceAccessRegistration({
        registration: tarball,
        availability: ApplicationRegistrationAvailability.NONE,
        workspaceId: WORKSPACE_A,
        grantedWorkspaceIds: [WORKSPACE_A],
      }),
    ).toBe(false);
  });

  describe('NPM registrations', () => {
    it('hides an unlisted one even with ALL', () => {
      expect(
        canWorkspaceAccessRegistration({
          registration: npm(false),
          availability: ApplicationRegistrationAvailability.ALL,
          workspaceId: WORKSPACE_A,
        }),
      ).toBe(false);
    });

    it('shows a listed one with ALL', () => {
      expect(
        canWorkspaceAccessRegistration({
          registration: npm(true),
          availability: ApplicationRegistrationAvailability.ALL,
          workspaceId: WORKSPACE_A,
        }),
      ).toBe(true);
    });

    it('shows an unlisted GRANTED one to the workspace holding the grant only', () => {
      const registration = npm(false);
      const availability = ApplicationRegistrationAvailability.GRANTED;

      expect(
        canWorkspaceAccessRegistration({
          registration,
          availability,
          workspaceId: WORKSPACE_A,
          grantedWorkspaceIds: [WORKSPACE_A],
        }),
      ).toBe(true);
      expect(
        canWorkspaceAccessRegistration({
          registration,
          availability,
          workspaceId: WORKSPACE_B,
          grantedWorkspaceIds: [WORKSPACE_A],
        }),
      ).toBe(false);
    });

    it('still serves an unlisted one installed in the workspace', () => {
      expect(
        canWorkspaceAccessRegistration({
          registration: npm(false),
          availability: ApplicationRegistrationAvailability.NONE,
          workspaceId: WORKSPACE_A,
          isInstalled: true,
        }),
      ).toBe(true);
    });
  });
});
