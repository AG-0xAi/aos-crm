import { createHash, randomBytes, randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import request from 'supertest';
import { getNonServerAdminAccessToken } from 'test/integration/graphql/suites/admin-panel/utils/make-admin-panel-api-request-as-non-server-admin.util';
import { authorizeApp } from 'test/integration/graphql/suites/user-session/utils/authorize-app.util';
import { registerTarballApp } from 'test/integration/application-registration/utils/register-tarball-app.util';
import { uninstallApplication } from 'test/integration/metadata/suites/application/utils/uninstall-application.util';
import { deleteApplicationRegistration } from 'test/integration/metadata/suites/application-registration/utils/delete-application-registration.util';
import { findOneRoleByLabel } from 'test/integration/metadata/suites/role/utils/find-one-role-by-label.util';
import { updateWorkspaceMemberRole } from 'test/integration/metadata/suites/role/utils/update-workspace-member-role.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { makeAdminPanelApiRequest } from 'test/integration/twenty-config/utils/make-admin-panel-api-request.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';

import { type ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { WORKSPACE_MEMBER_DATA_SEED_IDS } from 'src/engine/workspace-manager/dev-seeder/data/constants/workspace-member-data-seeds.constant';

/* global APPLE_JANE_ADMIN_ACCESS_TOKEN */

// CRM-065: per-workspace availability of application registrations. Workspace
// A is Apple and workspace B is YCombinator. The suite enters only through
// public endpoints: the admin and metadata GraphQL APIs, the tarball upload
// flow that registers an app, and the MCP endpoint. It never touches the
// database and never mocks the visibility rule. One OAuth test makes the
// access lookup itself fail, which no public endpoint can cause.
const FINANZAS_UNIVERSAL_IDENTIFIER = 'e591c455-b58d-471b-9b56-99d444b33c0c';
const NOT_FOUND_PATTERN = /not found/i;

const TOOL_NAMES = {
  list: 'list_templates',
  explore: 'explore_betty',
  install: 'install_template',
} as const;

const setAvailabilityMutation = gql`
  mutation SetAvailability(
    $applicationRegistrationId: UUID!
    $availability: ApplicationRegistrationAvailability!
  ) {
    setApplicationRegistrationAvailability(
      applicationRegistrationId: $applicationRegistrationId
      availability: $availability
    ) {
      applicationRegistrationId
      availability
    }
  }
`;

const findAvailabilityQuery = gql`
  query FindAvailability($applicationRegistrationId: UUID!) {
    findApplicationRegistrationAvailability(
      applicationRegistrationId: $applicationRegistrationId
    ) {
      availability
    }
  }
`;

const grantMutation = gql`
  mutation Grant($applicationRegistrationId: UUID!, $workspaceId: UUID!) {
    grantApplicationRegistrationToWorkspace(
      applicationRegistrationId: $applicationRegistrationId
      workspaceId: $workspaceId
    ) {
      id
      workspaceId
      workspaceName
      workspaceSubdomain
    }
  }
`;

const revokeMutation = gql`
  mutation Revoke($applicationRegistrationId: UUID!, $workspaceId: UUID!) {
    revokeApplicationRegistrationFromWorkspace(
      applicationRegistrationId: $applicationRegistrationId
      workspaceId: $workspaceId
    )
  }
`;

const grantsQuery = gql`
  query Grants($applicationRegistrationId: UUID!) {
    findApplicationRegistrationGrants(
      applicationRegistrationId: $applicationRegistrationId
    ) {
      workspaceId
      workspaceName
      workspaceSubdomain
    }
  }
`;

const catalogQuery = gql`
  query Catalog {
    findManyMarketplaceApps {
      id
    }
  }
`;

const detailQuery = gql`
  query Detail($universalIdentifier: String!) {
    findMarketplaceAppDetail(universalIdentifier: $universalIdentifier) {
      universalIdentifier
    }
  }
`;

const publicCatalogQuery = gql`
  query PublicCatalog {
    publicMarketplaceApps(isVetted: false) {
      id
    }
  }
`;

const publicDetailQuery = gql`
  query PublicDetail($universalIdentifier: String!) {
    publicMarketplaceAppDetail(universalIdentifier: $universalIdentifier) {
      universalIdentifier
    }
  }
`;

const createRegistrationMutation = gql`
  mutation CreateRegistration($input: CreateApplicationRegistrationInput!) {
    createApplicationRegistration(input: $input) {
      clientSecret
      applicationRegistration {
        id
        oAuthClientId
      }
    }
  }
`;

const registrationByClientIdQuery = gql`
  query RegistrationByClientId($clientId: String!) {
    findApplicationRegistrationByClientId(clientId: $clientId) {
      id
    }
  }
`;

const applicationsQuery = gql`
  query Applications {
    findManyApplications {
      universalIdentifier
      version
    }
  }
`;

const OAUTH_REDIRECT_URI = 'http://127.0.0.1:8123/callback';

const exchangeOAuthCode = async ({
  clientId,
  clientSecret,
  token,
}: {
  clientId: string;
  clientSecret?: string;
  token: string;
}): Promise<{ status: number; body: Record<string, unknown> }> => {
  const codeVerifier = randomBytes(32).toString('base64url');

  const { data, errors } = await authorizeApp({
    input: {
      clientId,
      redirectUrl: OAUTH_REDIRECT_URI,
      codeChallenge: createHash('sha256')
        .update(codeVerifier)
        .digest('base64url'),
    },
    token,
  });

  expect(errors).toBeUndefined();

  const code = new URL(data.authorizeApp.redirectUrl).searchParams.get('code');

  const response = await request(`http://localhost:${APP_PORT}`)
    .post('/oauth/token')
    .send({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: codeVerifier,
      redirect_uri: OAUTH_REDIRECT_URI,
    });

  return { status: response.status, body: response.body };
};

const installMutations = {
  installApplication: gql`
    mutation InstallApplication($universalIdentifier: String!) {
      installApplication(universalIdentifier: $universalIdentifier) {
        id
      }
    }
  `,
  installMarketplaceApp: gql`
    mutation InstallMarketplaceApp($universalIdentifier: String!) {
      installMarketplaceApp(universalIdentifier: $universalIdentifier)
    }
  `,
  triggerInstallApplication: gql`
    mutation TriggerInstallApplication($universalIdentifier: String!) {
      triggerInstallApplication(
        input: { universalIdentifier: $universalIdentifier }
      ) {
        jobId
      }
    }
  `,
};

const callMcpTool = async (
  token: string,
  toolName: string,
  toolArguments: object,
): Promise<Record<string, any>> => {
  const response = await request(`http://localhost:${APP_PORT}`)
    .post('/mcp')
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/json')
    .set('Accept', 'application/json')
    .send(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: `call-${randomUUID()}`,
        params: { name: toolName, arguments: toolArguments },
      }),
    )
    .expect(200);

  return JSON.parse(response.body.result.content[0].text);
};

describe('marketplace permissions per workspace (CRM-065)', () => {
  let tokenA: string;
  let tokenB: string;
  let nonServerAdminToken: string;
  const registered: { id: string; universalIdentifier: string }[] = [];

  const admin = (
    operation: { query: unknown; variables?: Record<string, unknown> },
    token?: string,
  ) => makeAdminPanelApiRequest(operation as never, token);

  const setAvailability = async (
    applicationRegistrationId: string,
    availability: ApplicationRegistrationAvailability,
  ) => {
    const response = await admin({
      query: setAvailabilityMutation,
      variables: { applicationRegistrationId, availability },
    });

    expect(response.body.errors).toBeUndefined();
  };

  const grant = (applicationRegistrationId: string, workspaceId: string) =>
    admin({
      query: grantMutation,
      variables: { applicationRegistrationId, workspaceId },
    });

  const revoke = (applicationRegistrationId: string, workspaceId: string) =>
    admin({
      query: revokeMutation,
      variables: { applicationRegistrationId, workspaceId },
    });

  const grantedWorkspaceIds = async (
    applicationRegistrationId: string,
  ): Promise<string[]> => {
    const response = await admin({
      query: grantsQuery,
      variables: { applicationRegistrationId },
    });

    expect(response.body.errors).toBeUndefined();

    return response.body.data.findApplicationRegistrationGrants.map(
      (row: { workspaceId: string }) => row.workspaceId,
    );
  };

  const registerCustomApp = async () => {
    const app = await registerTarballApp();

    registered.push(app);

    return app;
  };

  // Starts as LOCAL and owned by A, like an app under development
  const registerDevelopmentApp = async () => {
    const universalIdentifier = randomUUID();
    const response = await makeMetadataApiRequest(
      {
        query: createRegistrationMutation,
        variables: {
          input: { name: 'CRM-065 dev app', universalIdentifier },
        },
      },
      tokenA,
    );

    expect(response.body.errors).toBeUndefined();

    const { clientSecret, applicationRegistration } =
      response.body.data.createApplicationRegistration;

    registered.push({ id: applicationRegistration.id, universalIdentifier });

    return {
      id: applicationRegistration.id as string,
      universalIdentifier,
      clientId: applicationRegistration.oAuthClientId as string,
      clientSecret: clientSecret as string,
    };
  };

  const applicationRowsOf = async (
    universalIdentifier: string,
    token: string,
  ): Promise<{ version: string | null }[]> => {
    const response = await makeMetadataApiRequest(
      { query: applicationsQuery },
      token,
    );

    expect(response.body.errors).toBeUndefined();

    return response.body.data.findManyApplications
      .filter(
        (row: { universalIdentifier: string }) =>
          row.universalIdentifier === universalIdentifier,
      )
      .map(({ version }: { version: string | null }) => ({ version }));
  };

  const expectEveryInstallPathRefused = async (
    universalIdentifier: string,
    token: string,
  ) => {
    for (const mutation of Object.values(installMutations)) {
      const response = await makeMetadataApiRequest(
        { query: mutation, variables: { universalIdentifier } },
        token,
      );

      expectRefusedAsNotFound(response.body.errors);
    }
  };

  let finanzas: { id: string; universalIdentifier: string } | undefined;

  const registerFinanzasOnce = async () => {
    if (finanzas === undefined) {
      finanzas = await registerTarballApp({
        universalIdentifier: FINANZAS_UNIVERSAL_IDENTIFIER,
      });
      registered.push(finanzas);
    }

    return finanzas;
  };

  const catalogIds = async (token: string | null) => {
    const response = await makeMetadataApiRequest(
      { query: catalogQuery },
      token,
    );

    return (
      response.body.data?.findManyMarketplaceApps?.map(
        (app: { id: string }) => app.id,
      ) ?? []
    );
  };

  const publicCatalogIds = async () => {
    const response = await makeMetadataApiRequest(
      { query: publicCatalogQuery },
      null,
    );

    return (
      response.body.data?.publicMarketplaceApps?.map(
        (app: { id: string }) => app.id,
      ) ?? []
    );
  };

  const detailErrors = async (universalIdentifier: string, token: string) => {
    const response = await makeMetadataApiRequest(
      { query: detailQuery, variables: { universalIdentifier } },
      token,
    );

    return {
      found:
        response.body.data?.findMarketplaceAppDetail?.universalIdentifier ===
        universalIdentifier,
      errors: response.body.errors as { message: string }[] | undefined,
    };
  };

  const publicDetailFound = async (universalIdentifier: string) => {
    const response = await makeMetadataApiRequest(
      { query: publicDetailQuery, variables: { universalIdentifier } },
      null,
    );

    return (
      response.body.data?.publicMarketplaceAppDetail?.universalIdentifier ===
      universalIdentifier
    );
  };

  const expectRefusedAsNotFound = (
    errors: { message: string }[] | undefined,
  ) => {
    expect(errors).toBeDefined();
    expect(JSON.stringify(errors)).toMatch(NOT_FOUND_PATTERN);
  };

  beforeAll(async () => {
    tokenA = APPLE_JANE_ADMIN_ACCESS_TOKEN;
    tokenB = await generateYCombinatorAdminAccessToken();
    nonServerAdminToken = await getNonServerAdminAccessToken();
  });

  afterAll(async () => {
    for (const { id, universalIdentifier } of registered) {
      for (const token of [tokenA, tokenB]) {
        await uninstallApplication({
          universalIdentifier,
          token,
          expectToFail: false,
        }).catch(() => undefined);
      }

      await deleteApplicationRegistration({
        input: { id },
        token: tokenA,
      }).catch(() => undefined);
    }
  });

  describe('R1.1 grants are idempotent, revocable and admin-only', () => {
    it('grants A twice, grants B and revokes A: B stays once, A is gone', async () => {
      const { id } = await registerCustomApp();

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);

      const firstGrant = await grant(id, SEED_APPLE_WORKSPACE_ID);

      expect(firstGrant.body.errors).toBeUndefined();
      expect(
        firstGrant.body.data.grantApplicationRegistrationToWorkspace,
      ).toMatchObject({
        workspaceId: SEED_APPLE_WORKSPACE_ID,
        workspaceName: 'Apple',
        workspaceSubdomain: 'apple',
      });

      const secondGrant = await grant(id, SEED_APPLE_WORKSPACE_ID);

      expect(secondGrant.body.errors).toBeUndefined();
      expect(await grantedWorkspaceIds(id)).toEqual([SEED_APPLE_WORKSPACE_ID]);

      await grant(id, SEED_YCOMBINATOR_WORKSPACE_ID);

      const revoked = await revoke(id, SEED_APPLE_WORKSPACE_ID);

      expect(revoked.body.errors).toBeUndefined();
      expect(await grantedWorkspaceIds(id)).toEqual([
        SEED_YCOMBINATOR_WORKSPACE_ID,
      ]);

      const listed = await admin({
        query: grantsQuery,
        variables: { applicationRegistrationId: id },
      });

      expect(listed.body.data.findApplicationRegistrationGrants).toEqual([
        expect.objectContaining({
          workspaceId: SEED_YCOMBINATOR_WORKSPACE_ID,
          workspaceSubdomain: expect.any(String),
        }),
      ]);
    });

    describe('a workspace admin who is not a server admin', () => {
      let originalRoleId: string;

      beforeAll(async () => {
        originalRoleId = (
          await findOneRoleByLabel({ label: 'Impersonate-only' })
        ).id;

        const adminRole = await findOneRoleByLabel({ label: 'Admin' });

        await updateWorkspaceMemberRole({
          input: {
            roleId: adminRole.id,
            workspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.SCOTT,
          },
        });
      });

      afterAll(async () => {
        await updateWorkspaceMemberRole({
          input: {
            roleId: originalRoleId,
            workspaceMemberId: WORKSPACE_MEMBER_DATA_SEED_IDS.SCOTT,
          },
        });
      });

      it('is refused on every admin mutation and cannot grant its own workspace', async () => {
        const { id, universalIdentifier } = await registerCustomApp();

        const refusedSet = await admin(
          {
            query: setAvailabilityMutation,
            variables: {
              applicationRegistrationId: id,
              availability: ApplicationRegistrationAvailability.ALL,
            },
          },
          nonServerAdminToken,
        );
        const refusedGrant = await admin(
          {
            query: grantMutation,
            variables: {
              applicationRegistrationId: id,
              workspaceId: SEED_APPLE_WORKSPACE_ID,
            },
          },
          nonServerAdminToken,
        );
        const refusedRevoke = await admin(
          {
            query: revokeMutation,
            variables: {
              applicationRegistrationId: id,
              workspaceId: SEED_APPLE_WORKSPACE_ID,
            },
          },
          nonServerAdminToken,
        );
        const refusedList = await admin(
          {
            query: grantsQuery,
            variables: { applicationRegistrationId: id },
          },
          nonServerAdminToken,
        );

        expect(refusedSet.body.errors).toBeDefined();
        expect(refusedGrant.body.errors).toBeDefined();
        expect(refusedRevoke.body.errors).toBeDefined();
        expect(refusedList.body.errors).toBeDefined();

        expect(await grantedWorkspaceIds(id)).toEqual([]);
        expect(await catalogIds(nonServerAdminToken)).not.toContain(
          universalIdentifier,
        );
        expect(await catalogIds(tokenB)).not.toContain(universalIdentifier);
        expect(await publicCatalogIds()).not.toContain(universalIdentifier);
      });
    });
  });

  describe('R3.1 a new TARBALL upload reaches nobody until it is granted', () => {
    it('starts hidden, stays hidden when GRANTED without grants, and appears only for the granted workspace', async () => {
      const { id, universalIdentifier } = await registerCustomApp();

      const initial = await admin({
        query: findAvailabilityQuery,
        variables: { applicationRegistrationId: id },
      });

      expect(initial.body.data.findApplicationRegistrationAvailability).toEqual(
        { availability: ApplicationRegistrationAvailability.NONE },
      );

      for (const token of [tokenA, tokenB]) {
        expect(await catalogIds(token)).not.toContain(universalIdentifier);
        expect((await detailErrors(universalIdentifier, token)).found).toBe(
          false,
        );
      }

      expect(await publicCatalogIds()).not.toContain(universalIdentifier);

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);

      for (const token of [tokenA, tokenB]) {
        expect(await catalogIds(token)).not.toContain(universalIdentifier);
      }

      await grant(id, SEED_APPLE_WORKSPACE_ID);

      expect(await catalogIds(tokenA)).toContain(universalIdentifier);
      expect((await detailErrors(universalIdentifier, tokenA)).found).toBe(
        true,
      );
      expect(await catalogIds(tokenB)).not.toContain(universalIdentifier);
      expect((await detailErrors(universalIdentifier, tokenB)).found).toBe(
        false,
      );
      expect(await publicCatalogIds()).not.toContain(universalIdentifier);
      expect(await publicDetailFound(universalIdentifier)).toBe(false);
    });
  });

  describe('R2.1 one rule on every path', () => {
    it('refuses every install path by id to the workspace without the grant and lets the granted one through', async () => {
      const { id, universalIdentifier } = await registerCustomApp();

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_APPLE_WORKSPACE_ID);

      for (const mutation of Object.values(installMutations)) {
        const fromB = await makeMetadataApiRequest(
          { query: mutation, variables: { universalIdentifier } },
          tokenB,
        );

        expectRefusedAsNotFound(fromB.body.errors);

        const fromA = await makeMetadataApiRequest(
          { query: mutation, variables: { universalIdentifier } },
          tokenA,
        );

        // The install itself may fail later or already be done by a previous
        // path; what matters is that the access rule did not refuse it.
        expect(JSON.stringify(fromA.body.errors ?? [])).not.toMatch(
          /No application registration found|Application registration not found/i,
        );
      }
    });

    it('hides a GRANTED app from the workspace without the grant in the catalog, the detail and the public catalog', async () => {
      const { id, universalIdentifier } = await registerCustomApp();

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_YCOMBINATOR_WORKSPACE_ID);

      expect(await catalogIds(tokenB)).toContain(universalIdentifier);
      expect(await catalogIds(tokenA)).not.toContain(universalIdentifier);

      expectRefusedAsNotFound(
        (await detailErrors(universalIdentifier, tokenA)).errors,
      );
      expect(await publicCatalogIds()).not.toContain(universalIdentifier);
    });

    it('shows an ALL app to everyone, including the public catalog', async () => {
      const { id, universalIdentifier } = await registerCustomApp();

      await setAvailability(id, ApplicationRegistrationAvailability.ALL);

      expect(await catalogIds(tokenA)).toContain(universalIdentifier);
      expect(await catalogIds(tokenB)).toContain(universalIdentifier);
      expect(await publicCatalogIds()).toContain(universalIdentifier);
      expect(await publicDetailFound(universalIdentifier)).toBe(true);
    });

    it('offers the Finanzas template through list_templates, explore_betty and install_template only to the granted workspace', async () => {
      const { id } = await registerFinanzasOnce();

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_APPLE_WORKSPACE_ID);

      const listedForA = await callMcpTool(tokenA, TOOL_NAMES.list, {});
      const listedForB = await callMcpTool(tokenB, TOOL_NAMES.list, {});

      expect(
        listedForA.templates.map((template: { id: string }) => template.id),
      ).toContain('finanzas');
      expect(listedForB.templates).toEqual([]);

      const exploredForA = await callMcpTool(tokenA, TOOL_NAMES.explore, {});
      const exploredForB = await callMcpTool(tokenB, TOOL_NAMES.explore, {});

      expect(
        exploredForA.templates.map((template: { id: string }) => template.id),
      ).toContain('finanzas');
      expect(exploredForB.templates).toEqual([]);

      const installForB = await callMcpTool(tokenB, TOOL_NAMES.install, {
        templateId: 'finanzas',
      });

      expect(installForB).toMatchObject({
        success: false,
        status: 'unknown_template',
      });

      const installForA = await callMcpTool(tokenA, TOOL_NAMES.install, {
        templateId: 'finanzas',
      });

      expect(installForA.status).not.toBe('unknown_template');
    });

    it('offers nothing through the template tools once the template is NONE for a workspace that has not installed it', async () => {
      const { id } = await registerFinanzasOnce();

      await setAvailability(id, ApplicationRegistrationAvailability.NONE);

      const listedForB = await callMcpTool(tokenB, TOOL_NAMES.list, {});
      const installForB = await callMcpTool(tokenB, TOOL_NAMES.install, {
        templateId: 'finanzas',
      });

      expect(listedForB.templates).toEqual([]);
      expect(installForB).toMatchObject({
        success: false,
        status: 'unknown_template',
      });
    });
  });

  describe('R2.2 the OAuth code exchange never opens an app to a workspace', () => {
    it('does not count a dev app authorized from B as installed once it becomes a NONE tarball', async () => {
      const { id, universalIdentifier, clientId, clientSecret } =
        await registerDevelopmentApp();

      // Twice each: the second exchange finds the row the first one left
      for (const token of [tokenA, tokenB, tokenA, tokenB]) {
        const exchange = await exchangeOAuthCode({
          clientId,
          clientSecret,
          token,
        });

        expect(exchange.body.access_token).toEqual(expect.any(String));
        expect(await applicationRowsOf(universalIdentifier, token)).toEqual([
          { version: null },
        ]);
      }

      await registerTarballApp({ universalIdentifier });

      expect(await catalogIds(tokenB)).not.toContain(universalIdentifier);
      await expectEveryInstallPathRefused(universalIdentifier, tokenB);

      const expectExchangeRefusedForB = async () => {
        const refused = await exchangeOAuthCode({
          clientId,
          clientSecret,
          token: tokenB,
        });

        expect(refused.status).toBe(400);
        expect(refused.body.error).toBe('access_denied');
        expect(refused.body.access_token).toBeUndefined();
      };

      await expectExchangeRefusedForB();

      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_APPLE_WORKSPACE_ID);
      await expectExchangeRefusedForB();

      const fromA = await exchangeOAuthCode({
        clientId,
        clientSecret,
        token: tokenA,
      });

      expect(fromA.body.access_token).toEqual(expect.any(String));
    });

    it('keeps the exchange of a workspace that really installed the app after its grant is revoked', async () => {
      const { id, universalIdentifier, clientId, clientSecret } =
        await registerDevelopmentApp();

      await registerTarballApp({ universalIdentifier });
      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_YCOMBINATOR_WORKSPACE_ID);

      for (const revokeFirst of [false, true]) {
        if (revokeFirst) {
          await revoke(id, SEED_YCOMBINATOR_WORKSPACE_ID);
        }

        const exchange = await exchangeOAuthCode({
          clientId,
          clientSecret,
          token: tokenB,
        });

        expect(exchange.body.access_token).toEqual(expect.any(String));
        expect(await applicationRowsOf(universalIdentifier, tokenB)).toEqual([
          { version: '1.0.0' },
        ]);
      }
    });

    it('issues no token and creates no row when the access lookup fails, then follows the rule again', async () => {
      const { id, universalIdentifier, clientId, clientSecret } =
        await registerDevelopmentApp();

      await registerTarballApp({ universalIdentifier });
      await setAvailability(id, ApplicationRegistrationAvailability.GRANTED);
      await grant(id, SEED_APPLE_WORKSPACE_ID);

      const lookupFailure = jest
        .spyOn(
          getAppProviderByClassName<ApplicationRegistrationLookupService>(
            'ApplicationRegistrationLookupService',
          ),
          'findGrantedRegistrationIds',
        )
        .mockRejectedValue(new Error('access lookup down'));

      try {
        for (const token of [tokenA, tokenB]) {
          const refused = await exchangeOAuthCode({
            clientId,
            clientSecret,
            token,
          });

          expect(refused.status).toBe(400);
          expect(refused.body.error).toBe('access_denied');
          expect(refused.body.access_token).toBeUndefined();
        }

        expect(lookupFailure).toHaveBeenCalledTimes(2);
      } finally {
        lookupFailure.mockRestore();
      }

      for (const token of [tokenA, tokenB]) {
        expect(await applicationRowsOf(universalIdentifier, token)).toEqual([]);
      }

      await expectEveryInstallPathRefused(universalIdentifier, tokenB);

      const fromB = await exchangeOAuthCode({
        clientId,
        clientSecret,
        token: tokenB,
      });

      expect(fromB.body.error).toBe('access_denied');
      expect(await applicationRowsOf(universalIdentifier, tokenB)).toEqual([]);

      const fromA = await exchangeOAuthCode({
        clientId,
        clientSecret,
        token: tokenA,
      });

      expect(fromA.body.access_token).toEqual(expect.any(String));
      expect(await applicationRowsOf(universalIdentifier, tokenA)).toEqual([
        { version: '1.0.0' },
      ]);
    });

    it('rejects NONE and GRANTED on an OAUTH_ONLY registration, whose exchange keeps working', async () => {
      const registration = await request(`http://localhost:${APP_PORT}`)
        .post('/oauth/register')
        .send({
          client_name: 'CRM-065 OAuth-only client',
          redirect_uris: [OAUTH_REDIRECT_URI],
        })
        .expect(201);
      const clientId = registration.body.client_id;

      const exchange = await exchangeOAuthCode({ clientId, token: tokenB });

      expect(exchange.body.access_token).toEqual(expect.any(String));

      const repeated = await exchangeOAuthCode({ clientId, token: tokenB });

      expect(repeated.body.access_token).toEqual(expect.any(String));

      const found = await makeMetadataApiRequest(
        { query: registrationByClientIdQuery, variables: { clientId } },
        tokenB,
      );
      const { id } = found.body.data.findApplicationRegistrationByClientId;

      for (const availability of [
        ApplicationRegistrationAvailability.NONE,
        ApplicationRegistrationAvailability.GRANTED,
      ]) {
        const response = await admin({
          query: setAvailabilityMutation,
          variables: { applicationRegistrationId: id, availability },
        });

        expect(JSON.stringify(response.body.errors)).toMatch(/OAuth-only/);
      }
    });
  });
});
