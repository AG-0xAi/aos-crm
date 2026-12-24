import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { ADD_VIEW_CONTRACT_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-view-contract-upgrade-command-name.constant';
import { ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-51/add-view-contract-task-upgrade-command-name.constant';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { DEFAULT_VIEW_CONTRACT_FRESHNESS_DAYS } from 'src/engine/metadata-modules/view/constants/default-view-contract-freshness-days.constant';
import { ViewEntity } from 'src/engine/metadata-modules/view/entities/view.entity';
import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type CompleteViewContract } from 'src/engine/metadata-modules/view/types/complete-view-contract.type';
import { WorkspaceRelatedEntity } from 'src/engine/workspace-manager/types/workspace-related-entity.type';

// The nullable items are only empty on the INCOMPLETE contracts that the 2.51
// upgrade gave to views that already existed.
@Entity({ name: 'viewContract', schema: 'core' })
@WasIntroducedInUpgrade({
  upgradeCommandName: ADD_VIEW_CONTRACT_UPGRADE_COMMAND_NAME,
})
@Unique('IDX_VIEW_CONTRACT_WORKSPACE_ID_VIEW_ID_UNIQUE', [
  'workspaceId',
  'viewId',
])
export class ViewContractEntity extends WorkspaceRelatedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: false, type: 'uuid' })
  viewId: string;

  @ManyToOne(() => ViewEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'viewId' })
  view: Relation<ViewEntity>;

  @Column({ nullable: true, type: 'text' })
  purpose: string | null;

  @Column({ nullable: true, type: 'jsonb' })
  universe: CompleteViewContract['universe'] | null;

  @Column({ nullable: false, type: 'jsonb', default: [] })
  fieldSources: CompleteViewContract['fieldSources'];

  @Column({ nullable: false, type: 'jsonb', default: [] })
  events: CompleteViewContract['events'];

  @Column({ nullable: true, type: 'jsonb' })
  responsible: CompleteViewContract['responsible'] | null;

  @Column({ nullable: true, type: 'uuid' })
  ownerWorkspaceMemberId: string | null;

  @Column({
    nullable: false,
    type: 'int',
    default: DEFAULT_VIEW_CONTRACT_FRESHNESS_DAYS,
  })
  expectedFreshnessDays: number;

  @Column({ nullable: true, type: 'date' })
  expiresOn: string | null;

  @Column({ nullable: false, type: 'text' })
  status: ViewContractStatus;

  @Column({ nullable: true, type: 'timestamptz' })
  lastDataChangeAt: Date | null;

  @Column({ nullable: true, type: 'timestamptz' })
  lastReviewedAt: Date | null;

  // When the contract last entered its current status
  @WasIntroducedInUpgrade({
    upgradeCommandName: ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'timestamptz' })
  statusChangedAt: Date | null;

  // The task of the contract, open or not
  @WasIntroducedInUpgrade({
    upgradeCommandName: ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'uuid' })
  taskId: string | null;

  // The text last written to that task, so what its owner adds is only
  // replaced when there is something new to say
  @WasIntroducedInUpgrade({
    upgradeCommandName: ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'text' })
  taskBody: string | null;

  @WasIntroducedInUpgrade({
    upgradeCommandName: ADD_VIEW_CONTRACT_TASK_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: false, type: 'jsonb', default: [] })
  selectWarnings: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
