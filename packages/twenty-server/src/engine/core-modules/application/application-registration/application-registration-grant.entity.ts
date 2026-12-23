import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';

import { ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-application-registration-availability-upgrade-command-name.constant';
import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { UserEntity } from 'src/engine/core-modules/user/user.entity';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';

@Entity({ name: 'applicationRegistrationGrant', schema: 'core' })
@WasIntroducedInUpgrade({
  upgradeCommandName:
    ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME,
})
@Unique('IDX_APP_REGISTRATION_GRANT_REGISTRATION_ID_WORKSPACE_ID_UNIQUE', [
  'applicationRegistrationId',
  'workspaceId',
])
@Index('IDX_APP_REGISTRATION_GRANT_WORKSPACE_ID', ['workspaceId'])
export class ApplicationRegistrationGrantEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: false, type: 'uuid' })
  applicationRegistrationId: string;

  @ManyToOne(() => ApplicationRegistrationEntity, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'applicationRegistrationId' })
  applicationRegistration: Relation<ApplicationRegistrationEntity>;

  @Column({ nullable: false, type: 'uuid' })
  workspaceId: string;

  @ManyToOne(() => WorkspaceEntity, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Relation<WorkspaceEntity>;

  @Column({ nullable: true, type: 'uuid' })
  grantedByUserId: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'grantedByUserId' })
  grantedByUser: Relation<UserEntity> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
