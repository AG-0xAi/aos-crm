import { getAppProviderByClassName } from 'test/integration/utils/get-app-provider-by-class-name.util';

import { type AskForViewContractInSkillsCommand } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1798164714000-ask-for-view-contract-in-skills.command';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import {
  SEED_APPLE_WORKSPACE_ID,
  SEED_YCOMBINATOR_WORKSPACE_ID,
} from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';

const SKILL_NAMES = [
  'dashboard-building',
  'view-building',
  'workflow-building',
  'workspace-demo-seeding',
];
const STALE_CONTENT = 'Content from before the view contract';

type SkillRow = {
  name: string;
  content: string;
  updatedAt: Date;
};

const findSkills = (workspaceId: string): Promise<SkillRow[]> =>
  global.testDataSource.query(
    `SELECT "name", "content", "updatedAt" FROM core."skill"
     WHERE "workspaceId" = $1 ORDER BY "name"`,
    [workspaceId],
  );

const isRewritten = ({ name }: SkillRow) => SKILL_NAMES.includes(name);

describe('2.51 workspace command 1798164714000 - ask for the view contract in skills (integration)', () => {
  it.each([SEED_APPLE_WORKSPACE_ID, SEED_YCOMBINATOR_WORKSPACE_ID])(
    'R1.1: rewrites only its four skills of workspace %s, once',
    async (workspaceId) => {
      const command =
        getAppProviderByClassName<AskForViewContractInSkillsCommand>(
          'AskForViewContractInSkillsCommand',
        );
      const args = { workspaceId, options: {}, index: 0, total: 1 };
      const seededSkills = await findSkills(workspaceId);

      await global.testDataSource.query(
        `UPDATE core."skill" SET "content" = $1
         WHERE "workspaceId" = $2 AND "name" = ANY($3)`,
        [STALE_CONTENT, workspaceId, SKILL_NAMES],
      );
      await getAppProviderByClassName<WorkspaceCacheService>(
        'WorkspaceCacheService',
      ).invalidateAndRecompute(workspaceId, ['flatSkillMaps']);

      const otherSkills = (await findSkills(workspaceId)).filter(
        (skill) => !isRewritten(skill),
      );

      await command.runOnWorkspace(args);

      const skillsAfterFirstRun = await findSkills(workspaceId);
      const rewrittenSkills = skillsAfterFirstRun.filter(isRewritten);

      expect(rewrittenSkills.map(({ name }) => name)).toEqual(SKILL_NAMES);
      expect(rewrittenSkills.map(({ content }) => content)).toEqual(
        seededSkills.filter(isRewritten).map(({ content }) => content),
      );

      for (const { content } of rewrittenSkills) {
        expect(content).toMatch(/view contract|list_views_by_event/);
      }

      expect(
        skillsAfterFirstRun.filter((skill) => !isRewritten(skill)),
      ).toEqual(otherSkills);

      await command.runOnWorkspace(args);

      expect(await findSkills(workspaceId)).toEqual(skillsAfterFirstRun);
    },
  );
});
