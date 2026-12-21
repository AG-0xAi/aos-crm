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

const registration = {
  id: REGISTRATION_ID,
  universalIdentifier: 'app-uid',
  name: 'Tarball app',
  sourceType: ApplicationRegistrationSourceType.TARBALL,
  isListed: false,
  oAuthClientSecretHash: null,
  oAuthScopes: ['api'],
};

const buildExchange = (workspaceId: string) => {
  const withLock = jest.fn().mockResolvedValue(true);
  const applicationService = { create: jest.fn() };
  const applicationRepository = { findOne: jest.fn().mockResolvedValue(null) };

  const installService = new ApplicationInstallService(
    { findOne: jest.fn().mockResolvedValue(registration) } as never,
    {} as never,
    { findByUniversalIdentifier: jest.fn().mockResolvedValue(null) } as never,
    {
      findGrantedRegistrationIds: jest
        .fn()
        .mockResolvedValue(
          new Set(workspaceId === WORKSPACE_A ? [REGISTRATION_ID] : []),
        ),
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
    {
      generateApplicationTokenPair: jest.fn().mockResolvedValue({
        applicationAccessToken: { token: 'access' },
        applicationRefreshToken: { token: 'refresh' },
      }),
    } as never,
    { recordAuthorization: jest.fn() } as never,
    { findOneByClientId: jest.fn().mockResolvedValue(registration) } as never,
    applicationService as never,
    installService,
    { get: jest.fn().mockReturnValue('1h') } as never,
  );

  return {
    withLock,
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
});
