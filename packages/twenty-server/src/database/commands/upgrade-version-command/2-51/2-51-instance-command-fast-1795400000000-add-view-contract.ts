import { type QueryRunner } from 'typeorm';

import { BACKFILL_VIEW_CONTRACTS_MARKER_KEY } from 'src/database/commands/upgrade-version-command/2-51/constants/backfill-view-contracts-marker-key.constant';
import { addViewContractSchema } from 'src/database/commands/upgrade-version-command/2-51/utils/add-view-contract-schema.util';
import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

@RegisteredInstanceCommand('2.51.0', 1795400000000)
export class AddViewContractFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await addViewContractSchema(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The backfill writes into the table dropped here, so it must run again
    // after the next up, without leaving a second task per view. Its tasks go
    // to the trash, not away: someone may have worked on them
    const markers: { workspaceId: string; value: string[] }[] =
      await queryRunner.query(
        `SELECT "workspaceId", "value" FROM "core"."keyValuePair"
         WHERE "key" = $1 AND "userId" IS NULL AND "applicationId" IS NULL`,
        [BACKFILL_VIEW_CONTRACTS_MARKER_KEY],
      );

    for (const { workspaceId, value: taskIds } of markers) {
      if (taskIds.length === 0) {
        continue;
      }

      await queryRunner.query(
        `UPDATE "${getWorkspaceSchemaName(workspaceId)}"."task" SET "deletedAt" = now() WHERE "id" = ANY($1::uuid[]) AND "deletedAt" IS NULL`,
        [taskIds],
      );
    }

    await queryRunner.query(
      `DELETE FROM "core"."keyValuePair"
       WHERE "key" = $1 AND "userId" IS NULL AND "applicationId" IS NULL`,
      [BACKFILL_VIEW_CONTRACTS_MARKER_KEY],
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "core"."viewContract"`);
  }
}
