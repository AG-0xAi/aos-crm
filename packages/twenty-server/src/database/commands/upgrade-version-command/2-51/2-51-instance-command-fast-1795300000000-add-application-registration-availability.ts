import { type QueryRunner } from 'typeorm';

import { BACKFILL_AVAILABILITY_MARKER_KEY } from 'src/database/commands/upgrade-version-command/2-51/2-51-workspace-command-1795300000001-backfill-application-registration-availability.command';
import { addApplicationRegistrationAvailabilitySchema } from 'src/database/commands/upgrade-version-command/2-51/utils/add-application-registration-availability-schema.util';
import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.51.0', 1795300000000)
export class AddApplicationRegistrationAvailabilityFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await addApplicationRegistrationAvailabilitySchema(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The backfill writes into the tables dropped here, so it must run again after the next up
    await queryRunner.query(
      `DELETE FROM "core"."keyValuePair"
       WHERE "key" = $1
         AND "userId" IS NULL AND "workspaceId" IS NULL AND "applicationId" IS NULL`,
      [BACKFILL_AVAILABILITY_MARKER_KEY],
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "core"."applicationRegistrationGrant"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "core"."applicationRegistrationAccess"`,
    );
  }
}
