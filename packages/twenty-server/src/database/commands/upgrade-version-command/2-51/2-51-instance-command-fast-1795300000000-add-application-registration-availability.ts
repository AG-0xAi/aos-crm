import { type QueryRunner } from 'typeorm';

import { addApplicationRegistrationAvailabilitySchema } from 'src/database/commands/upgrade-version-command/2-51/utils/add-application-registration-availability-schema.util';
import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.51.0', 1795300000000)
export class AddApplicationRegistrationAvailabilityFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await addApplicationRegistrationAvailabilitySchema(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "core"."applicationRegistrationGrant"`,
    );
    await queryRunner.query(
      `ALTER TABLE "core"."applicationRegistration" DROP COLUMN IF EXISTS "availability"`,
    );
  }
}
