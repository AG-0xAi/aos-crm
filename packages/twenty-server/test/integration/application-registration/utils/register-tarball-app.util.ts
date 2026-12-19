import crypto from 'crypto';

import { completeAppTarballUpload } from 'test/integration/metadata/suites/application/utils/complete-app-tarball-upload.util';
import { createAppTarball } from 'test/integration/metadata/suites/application/utils/create-app-tarball.util';
import { createAppTarballUpload } from 'test/integration/metadata/suites/application/utils/create-app-tarball-upload.util';
import { putApplicationFileUploadTarget } from 'test/integration/metadata/suites/application/utils/put-application-file-upload-target.util';

const buildManifest = (universalIdentifier: string) =>
  JSON.stringify({
    application: {
      universalIdentifier,
      displayName: `CRM-065 custom app ${universalIdentifier}`,
      description: 'A custom app registered through the tarball upload flow',
      icon: 'IconTestPipe',
      defaultRoleUniversalIdentifier: crypto.randomUUID(),
      applicationVariables: {},
      packageJsonChecksum: null,
      yarnLockChecksum: null,
    },
    roles: [],
    skills: [],
    objects: [],
    fields: [],
    logicFunctions: [],
    frontComponents: [],
    publicAssets: [],
    views: [],
    navigationMenuItems: [],
    pageLayouts: [],
    pageLayoutTabs: [],
    pageLayoutWidgets: [],
  });

// Registers a TARBALL app the way the operator does: tarball straight to
// storage, then completeAppTarballUpload. No database access.
export const registerTarballApp = async ({
  universalIdentifier = crypto.randomUUID(),
  token,
}: {
  universalIdentifier?: string;
  token?: string;
} = {}): Promise<{ id: string; universalIdentifier: string }> => {
  const tarball = await createAppTarball({
    'manifest.json': buildManifest(universalIdentifier),
    'package.json': JSON.stringify({
      name: `crm-065-${universalIdentifier}`,
      version: '1.0.0',
    }),
  });

  const { data, errors } = await createAppTarballUpload({
    size: tarball.length,
    token,
  });

  if (errors !== undefined || data === undefined) {
    throw new Error(`createFileUpload failed: ${JSON.stringify(errors)}`);
  }

  const putResponse = await putApplicationFileUploadTarget({
    uploadTarget: data.createFileUpload,
    body: tarball,
  });

  if (putResponse.status !== 204) {
    throw new Error(`Tarball upload answered ${putResponse.status}`);
  }

  const completion = await completeAppTarballUpload({
    fileId: data.createFileUpload.fileId,
    token,
  });

  if (completion.data === undefined) {
    throw new Error(
      `completeAppTarballUpload failed: ${JSON.stringify(completion.errors)}`,
    );
  }

  return {
    id: completion.data.completeAppTarballUpload.id,
    universalIdentifier,
  };
};
