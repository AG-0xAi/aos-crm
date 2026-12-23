import crypto from 'crypto';

import { OAuthService } from 'src/engine/core-modules/application/application-oauth/oauth.service';
import { ApplicationInstallService } from 'src/engine/core-modules/application/application-install/application-install.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

const REGISTRATION_ID = 'registration-id';
const WORKSPACE_A = 'workspace-a';
const WORKSPACE_B = 'workspace-b';
const CODE = 'auth-code';
const CODE_VERIFIER = 'verifier';
const CLIENT_ID = 'client-id';
const REDIRECT_URI = 'http://127.0.0.1:8123/callback';

const baseRegistration = {
  id: REGISTRATION_ID,
  universalIdentifier: 'app-uid',
  name: 'Tarball app',
  latestAvailableVersion: '3.0.0',
  isListed: false,
  oAuthClientSecretHash: null,
  oAuthScopes: ['api'],
};

const buildExchange = (
  workspaceId: string,
  {
    sourceType = ApplicationRegistrationSourceType.TARBALL,
    accessLookupError,
    installError,
    existingApplication = null,
  }: {
    sourceType?: ApplicationRegistrationSourceType;
    accessLookupError?: Error;
    installError?: Error;
    existingApplication?: { id: string; version: string | null } | null;
  } = {},
) => {
  const registration = { ...baseRegistration, sourceType };
  const withLock =
    installError === undefined
      ? jest.fn().mockResolvedValue(true)
      : jest.fn().mockRejectedValue(installError);
  const generateApplicationTokenPair = jest.fn().mockResolvedValue({
    applicationAccessToken: { token: 'access' },
    applicationRefreshToken: { token: 'refresh' },
  });
  const applicationService = { create: jest.fn() };
  const applicationRepository = {
    findOne: jest.fn().mockResolvedValue(existingApplication),
  };

  const installService = new ApplicationInstallService(
    { findOne: jest.fn().mockResolvedValue(registration) } as never,
    {} as never,
    {
      findByUniversalIdentifier: jest
        .fn()
        .mockResolvedValue(existingApplication),
    } as never,
    {
      findGrantedRegistrationIds:
        accessLookupError === undefined
          ? jest
              .fn()
              .mockResolvedValue(
                new Set(workspaceId === WORKSPACE_A ? [REGISTRATION_ID] : []),
              )
          : jest.fn().mockRejectedValue(accessLookupError),
      findAvailabilityByRegistrationIds: jest
        .fn()
        .mockResolvedValue(
          new Map([
            [REGISTRATION_ID, ApplicationRegistrationAvailability.GRANTED],
          ]),
        ),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { withLock } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  const challenge = crypto
    .createHash('sha256')
    .update(CODE_VERIFIER)
    .digest('base64url');

  const oauth = new OAuthService(
    {
      findOne: jest.fn().mockResolvedValue({
        id: 'token-id',
        expiresAt: new Date(Date.now() + 60_000),
        userId: 'user-id',
        workspaceId,
        context: {
          clientId: CLIENT_ID,
          redirectUri: REDIRECT_URI,
          codeChallenge: challenge,
          scope: 'api',
        },
      }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    } as never,
    applicationRepository as never,
    {} as never,
    { findOne: jest.fn().mockResolvedValue({ id: 'uw-id' }) } as never,
    { generateApplicationTokenPair } as never,
    { recordAuthorization: jest.fn() } as never,
    { findOneByClientId: jest.fn().mockResolvedValue(registration) } as never,
    applicationService as never,
    installService,
    { get: jest.fn().mockReturnValue('1h') } as never,
  );

  return {
    withLock,
    generateApplicationTokenPair,
    applicationService,
    exchange: () =>
      oauth.exchangeAuthorizationCode({
        authorizationCode: CODE,
        clientId: CLIENT_ID,
        codeVerifier: CODE_VERIFIER,
        redirectUri: REDIRECT_URI,
      }),
  };
};

describe('OAuth authorization-code exchange and the install access rule', () => {
  it('refuses workspace B and installs nothing, not even a bare application', async () => {
    const { exchange, withLock, applicationService } =
      buildExchange(WORKSPACE_B);

    const result = await exchange();

    expect(result).toMatchObject({ error: 'access_denied' });
    expect(withLock).not.toHaveBeenCalled();
    expect(applicationService.create).not.toHaveBeenCalled();
  });

  it('installs for the granted workspace A', async () => {
    const { exchange, withLock, applicationService } =
      buildExchange(WORKSPACE_A);

    applicationService.create.mockResolvedValue({ id: 'application-id' });

    const result = await exchange();

    expect(withLock).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ access_token: 'access' });
  });

  it.each([
    ['the access lookup fails', { accessLookupError: new Error('db down') }],
    ['the install fails', { installError: new Error('package not found') }],
  ])(
    'fails closed with no row and no token when %s',
    async (_title, failure) => {
      const { exchange, applicationService, generateApplicationTokenPair } =
        buildExchange(WORKSPACE_A, failure);

      const result = await exchange();

      expect(result).toMatchObject({ error: 'access_denied' });
      expect(applicationService.create).not.toHaveBeenCalled();
      expect(generateApplicationTokenPair).not.toHaveBeenCalled();
    },
  );

  it.each([
    ApplicationRegistrationSourceType.LOCAL,
    ApplicationRegistrationSourceType.TARBALL,
    ApplicationRegistrationSourceType.NPM,
  ])(
    'creates the fallback row of a %s registration without a version',
    async (sourceType) => {
      const { exchange, applicationService } = buildExchange(WORKSPACE_A, {
        sourceType,
      });

      applicationService.create.mockResolvedValue({ id: 'application-id' });

      expect(await exchange()).toMatchObject({ access_token: 'access' });
      expect(applicationService.create).toHaveBeenCalledWith(
        expect.objectContaining({ sourceType, version: null }),
      );
    },
  );

  it('keeps the versioned fallback row of an OAUTH_ONLY registration', async () => {
    const { exchange, applicationService } = buildExchange(WORKSPACE_B, {
      sourceType: ApplicationRegistrationSourceType.OAUTH_ONLY,
    });

    applicationService.create.mockResolvedValue({ id: 'application-id' });

    expect(await exchange()).toMatchObject({ access_token: 'access' });
    expect(applicationService.create).toHaveBeenCalledWith(
      expect.objectContaining({ version: '3.0.0' }),
    );
  });

  describe('when the workspace already has an application row', () => {
    const versionlessRow = { id: 'application-id', version: null };
    const versionedRow = { id: 'application-id', version: '1.0.0' };

    it.each([
      ApplicationRegistrationSourceType.TARBALL,
      ApplicationRegistrationSourceType.NPM,
    ])(
      'refuses a versionless row of a %s registration without a grant',
      async (sourceType) => {
        const { exchange, withLock, generateApplicationTokenPair } =
          buildExchange(WORKSPACE_B, {
            sourceType,
            existingApplication: versionlessRow,
          });

        const result = await exchange();

        expect(result).toMatchObject({ error: 'access_denied' });
        expect(result).not.toHaveProperty('access_token');
        expect(generateApplicationTokenPair).not.toHaveBeenCalled();
        expect(withLock).not.toHaveBeenCalled();
      },
    );

    it('fails closed when the access lookup fails', async () => {
      const { exchange, generateApplicationTokenPair } = buildExchange(
        WORKSPACE_A,
        {
          existingApplication: versionlessRow,
          accessLookupError: new Error('db down'),
        },
      );

      expect(await exchange()).toMatchObject({ error: 'access_denied' });
      expect(generateApplicationTokenPair).not.toHaveBeenCalled();
    });

    it.each([
      [
        'an installed app whose grant is gone',
        WORKSPACE_B,
        ApplicationRegistrationSourceType.TARBALL,
        versionedRow,
      ],
      [
        'a versionless row of a granted workspace',
        WORKSPACE_A,
        ApplicationRegistrationSourceType.TARBALL,
        versionlessRow,
      ],
      [
        'a versionless OAUTH_ONLY row',
        WORKSPACE_B,
        ApplicationRegistrationSourceType.OAUTH_ONLY,
        versionlessRow,
      ],
      [
        'a versionless LOCAL row',
        WORKSPACE_B,
        ApplicationRegistrationSourceType.LOCAL,
        versionlessRow,
      ],
    ])(
      'keeps issuing tokens for %s',
      async (_title, workspaceId, sourceType, existingApplication) => {
        const { exchange, withLock, applicationService } = buildExchange(
          workspaceId,
          { sourceType, existingApplication },
        );

        expect(await exchange()).toMatchObject({ access_token: 'access' });
        expect(withLock).not.toHaveBeenCalled();
        expect(applicationService.create).not.toHaveBeenCalled();
      },
    );
  });
});
