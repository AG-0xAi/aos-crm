import { type QueryRunner } from 'typeorm';

import { addViewContractTaskColumns } from 'src/database/commands/upgrade-version-command/2-51/utils/add-view-contract-task-columns.util';
import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.51.0', 1795600000000)
export class AddViewContractTaskFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await addViewContractTaskColumns(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE IF EXISTS "core"."viewContract"
         DROP COLUMN IF EXISTS "selectWarnings",
         DROP COLUMN IF EXISTS "taskBody",
         DROP COLUMN IF EXISTS "taskId",
         DROP COLUMN IF EXISTS "statusChangedAt"`,
    );
  }
}
