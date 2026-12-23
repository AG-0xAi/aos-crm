import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';

import { ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-application-registration-availability-upgrade-command-name.constant';
import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { UserEntity } from 'src/engine/core-modules/user/user.entity';

// One row per registration, written only by the backfill and by a server
// admin. With no row, a listed registration is ALL and an unlisted one is
// NONE. It lives in its own table so the
// applicationRegistration SELECTs never change shape.
@Entity({ name: 'applicationRegistrationAccess', schema: 'core' })
@WasIntroducedInUpgrade({
  upgradeCommandName:
    ADD_APPLICATION_REGISTRATION_AVAILABILITY_UPGRADE_COMMAND_NAME,
})
export class ApplicationRegistrationAccessEntity {
  @PrimaryColumn({ type: 'uuid' })
  applicationRegistrationId: string;

  @ManyToOne(() => ApplicationRegistrationEntity, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'applicationRegistrationId' })
  applicationRegistration: Relation<ApplicationRegistrationEntity>;

  @Column({ type: 'text', nullable: false })
  availability: ApplicationRegistrationAvailability;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @Column({ nullable: true, type: 'uuid' })
  updatedByUserId: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'updatedByUserId' })
  updatedByUser: Relation<UserEntity> | null;
}
