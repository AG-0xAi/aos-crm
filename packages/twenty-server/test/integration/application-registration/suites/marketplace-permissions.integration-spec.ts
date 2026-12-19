import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import request from 'supertest';
import { getNonServerAdminAccessToken } from 'test/integration/graphql/suites/admin-panel/utils/make-admin-panel-api-request-as-non-server-admin.util';
import { makeMetadataApiRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { makeAdminPanelApiRequest } from 'test/integration/twenty-config/utils/make-admin-panel-api-request.util';
import { generateYCombinatorAdminAccessToken } from 'test/integration/utils/generate-ycombinator-admin-access-token.util';
import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';

import { MARKETPLACE_CATALOG_CACHE_ENTITY_ID } from 'src/engine/core-modules/application/application-marketplace/constants/marketplace-apps-cache.constant';
import { type ApplicationRegistrationService } from 'src/engine/core-modules/application/application-registration/application-registration.service';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
import { type CoreEntityCacheService } from 'src/engine/core-entity-cache/services/core-entity-cache.service';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

/* global APPLE_JANE_ADMIN_ACCESS_TOKEN */

// CRM-065: per-workspace availability of application registrations. Workspace
// A is Apple and workspace B is YCombinator. Nothing here mocks the rule: the
// registrations, grants and installs are real rows read through the real
// resolvers and MCP tools.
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
      id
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
  let coreEntityCacheService: CoreEntityCacheService;
  let applicationRegistrationService: ApplicationRegistrationService;
  const createdRegistrationIds: string[] = [];
  let finanzasRegistrationId: string;
  let finanzasWasCreated = false;
  let finanzasOriginalAvailability: string | null = null;

  const invalidateCatalog = () =>
    coreEntityCacheService.invalidate(
      'marketplaceCatalog',
      MARKETPLACE_CATALOG_CACHE_ENTITY_ID,
    );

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
    await invalidateCatalog();
  };

  const grant = (applicationRegistrationId: string, workspaceId: string) =>
    admin({
      query: grantMutation,
      variables: { applicationRegistrationId, workspaceId },
    });

  const countGrants = async (
    applicationRegistrationId: string,
    workspaceId: string,
  ): Promise<number> => {
    const rows = await globalThis.testDataSource.query(
      `SELECT 1 FROM "core"."applicationRegistrationGrant"
       WHERE "applicationRegistrationId" = $1 AND "workspaceId" = $2`,
      [applicationRegistrationId, workspaceId],
    );

    return rows.length;
  };

  const createTarballRegistration = async (): Promise<{
    id: string;
    universalIdentifier: string;
  }> => {
    const universalIdentifier = randomUUID();
    const registration = await applicationRegistrationService.create({
      universalIdentifier,
      name: `CRM-065 custom app ${universalIdentifier}`,
      sourceType: ApplicationRegistrationSourceType.TARBALL,
      oAuthClientId: randomUUID(),
      oAuthRedirectUris: [],
      oAuthScopes: [],
      isListed: false,
      isVetted: false,
      ownerWorkspaceId: null,
    });

    createdRegistrationIds.push(registration.id);

    return { id: registration.id, universalIdentifier };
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
    coreEntityCacheService = getAppProviderByClassName<CoreEntityCacheService>(
      'CoreEntityCacheService',
    );
    applicationRegistrationService =
      getAppProviderByClassName<ApplicationRegistrationService>(
        'ApplicationRegistrationService',
      );

    const existing = await globalThis.testDataSource.query(
      `SELECT id, availability FROM "core"."applicationRegistration"
       WHERE "universalIdentifier" = $1`,
      [FINANZAS_UNIVERSAL_IDENTIFIER],
    );

    if (existing.length > 0) {
      finanzasRegistrationId = existing[0].id;
      finanzasOriginalAvailability = existing[0].availability;
    } else {
      const [{ id }] = await globalThis.testDataSource.query(
        `INSERT INTO "core"."applicationRegistration"
           ("universalIdentifier", name, "oAuthClientId", "sourceType", "isListed")
         VALUES ($1, 'Finanzas (CRM-065 test)', $2, 'tarball', false)
         RETURNING id`,
        [FINANZAS_UNIVERSAL_IDENTIFIER, randomUUID()],
      );

      finanzasRegistrationId = id;
      finanzasWasCreated = true;
    }
  });

  afterAll(async () => {
    await globalThis.testDataSource.query(
      `DELETE FROM "core"."applicationRegistrationGrant"
       WHERE "applicationRegistrationId" = $1`,
      [finanzasRegistrationId],
    );

    if (finanzasWasCreated) {
      await globalThis.testDataSource.query(
        `DELETE FROM "core"."applicationRegistration" WHERE id = $1`,
        [finanzasRegistrationId],
      );
    } else {
      await globalThis.testDataSource.query(
        `UPDATE "core"."applicationRegistration" SET availability = $2 WHERE id = $1`,
        [finanzasRegistrationId, finanzasOriginalAvailability],
      );
    }

    for (const id of createdRegistrationIds) {
      await globalThis.testDataSource.query(
        `DELETE FROM "core"."applicationRegistration" WHERE id = $1`,
        [id],
      );
    }

    await invalidateCatalog();
  });

  describe('R1.1 grants are idempotent, revocable and admin-only', () => {
    it('grants A twice, grants B and revokes A: B stays once, A is gone', async () => {
      const { id } = await createTarballRegistration();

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
      expect(await countGrants(id, SEED_APPLE_WORKSPACE_ID)).toBe(1);

      await grant(id, SEED_YCOMBINATOR_WORKSPACE_ID);

      const revoked = await admin({
        query: revokeMutation,
        variables: {
          applicationRegistrationId: id,
          workspaceId: SEED_APPLE_WORKSPACE_ID,
        },
      });

      expect(revoked.body.errors).toBeUndefined();
      expect(await countGrants(id, SEED_APPLE_WORKSPACE_ID)).toBe(0);
      expect(await countGrants(id, SEED_YCOMBINATOR_WORKSPACE_ID)).toBe(1);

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

    it('refuses a user who is not a server admin and changes nothing', async () => {
      const { id } = await createTarballRegistration();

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

      expect(refusedSet.body.errors).toBeDefined();
      expect(refusedGrant.body.errors).toBeDefined();
      expect(refusedRevoke.body.errors).toBeDefined();
      expect(await countGrants(id, SEED_APPLE_WORKSPACE_ID)).toBe(0);

      const [{ availability }] = await globalThis.testDataSource.query(
        `SELECT availability FROM "core"."applicationRegistration" WHERE id = $1`,
        [id],
      );

      expect(availability).toBe(ApplicationRegistrationAvailability.NONE);
    });
  });

  describe('R3.1 a new TARBALL upload reaches nobody until it is granted', () => {
    it('starts as NONE, stays hidden when GRANTED without grants, and appears only for the granted workspace', async () => {
      const { id, universalIdentifier } = await createTarballRegistration();

      const [{ availability }] = await globalThis.testDataSource.query(
        `SELECT availability FROM "core"."applicationRegistration" WHERE id = $1`,
        [id],
      );

      expect(availability).toBe(ApplicationRegistrationAvailability.NONE);

      await invalidateCatalog();

      for (const token of [tokenA, tokenB]) {
        expect(await catalogIds(token)).not.toContain(universalIdentifier);
        expect((await detailErrors(universalIdentifier, token)).found).toBe(
          false,
        );
      }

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
      const { id, universalIdentifier } = await createTarballRegistration();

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

        // The upload has no tarball, so the install itself may fail later;
        // what matters is that it was not refused by the access rule.
        expect(JSON.stringify(fromA.body.errors ?? [])).not.toMatch(
          /No application registration found|Application registration not found/i,
        );
      }
    });

    it('hides a GRANTED app from the workspace without the grant in the catalog, the detail and the public catalog', async () => {
      const { id, universalIdentifier } = await createTarballRegistration();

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
      const { id, universalIdentifier } = await createTarballRegistration();

      await setAvailability(id, ApplicationRegistrationAvailability.ALL);

      expect(await catalogIds(tokenA)).toContain(universalIdentifier);
      expect(await catalogIds(tokenB)).toContain(universalIdentifier);
      expect(await publicCatalogIds()).toContain(universalIdentifier);
      expect(await publicDetailFound(universalIdentifier)).toBe(true);
    });

    it('offers the Finanzas template through list_templates, explore_betty and install_template only to the granted workspace', async () => {
      await setAvailability(
        finanzasRegistrationId,
        ApplicationRegistrationAvailability.GRANTED,
      );
      await grant(finanzasRegistrationId, SEED_APPLE_WORKSPACE_ID);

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

    it('offers nothing through the template tools while the template is NONE for a workspace that has not installed it', async () => {
      await setAvailability(
        finanzasRegistrationId,
        ApplicationRegistrationAvailability.NONE,
      );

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
});
