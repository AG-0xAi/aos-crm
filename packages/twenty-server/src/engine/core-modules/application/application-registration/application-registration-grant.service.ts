import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';

import { ApplicationRegistrationGrantEntity } from 'src/engine/core-modules/application/application-registration/application-registration-grant.entity';
import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import {
  ApplicationRegistrationException,
  ApplicationRegistrationExceptionCode,
} from 'src/engine/core-modules/application/application-registration/application-registration.exception';
import { type ApplicationRegistrationGrantDTO } from 'src/engine/core-modules/application/application-registration/dtos/application-registration-grant.dto';
import { type ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';

@Injectable()
export class ApplicationRegistrationGrantService {
  constructor(
    @InjectRepository(ApplicationRegistrationEntity)
    private readonly applicationRegistrationRepository: Repository<ApplicationRegistrationEntity>,
    // Grants are instance-wide and read by registration, not owned by a workspace
    // eslint-disable-next-line twenty/prefer-workspace-scoped-repository
    @InjectRepository(ApplicationRegistrationGrantEntity)
    private readonly grantRepository: Repository<ApplicationRegistrationGrantEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
  ) {}

  async setAvailability({
    applicationRegistrationId,
    availability,
  }: {
    applicationRegistrationId: string;
    availability: ApplicationRegistrationAvailability;
  }): Promise<ApplicationRegistrationEntity> {
    await this.assertRegistrationExists(applicationRegistrationId);

    await this.applicationRegistrationRepository.update(
      applicationRegistrationId,
      { availability },
    );

    return this.applicationRegistrationRepository.findOneOrFail({
      where: { id: applicationRegistrationId },
    });
  }

  async grant({
    applicationRegistrationId,
    workspaceId,
    grantedByUserId,
  }: {
    applicationRegistrationId: string;
    workspaceId: string;
    grantedByUserId: string | null;
  }): Promise<ApplicationRegistrationGrantDTO> {
    await this.assertRegistrationExists(applicationRegistrationId);

    if (!(await this.workspaceRepository.existsBy({ id: workspaceId }))) {
      throw new ApplicationRegistrationException(
        `Workspace ${workspaceId} not found`,
        ApplicationRegistrationExceptionCode.INVALID_INPUT,
      );
    }

    await this.grantRepository
      .createQueryBuilder()
      .insert()
      .values({ applicationRegistrationId, workspaceId, grantedByUserId })
      .orIgnore()
      .execute();

    const grants = await this.findGrants({
      applicationRegistrationId,
      workspaceId,
    });

    return grants[0];
  }

  async revoke({
    applicationRegistrationId,
    workspaceId,
  }: {
    applicationRegistrationId: string;
    workspaceId: string;
  }): Promise<boolean> {
    await this.assertRegistrationExists(applicationRegistrationId);

    await this.grantRepository.delete({
      applicationRegistrationId,
      workspaceId,
    });

    return true;
  }

  async findGrants({
    applicationRegistrationId,
    workspaceId,
  }: {
    applicationRegistrationId: string;
    workspaceId?: string;
  }): Promise<ApplicationRegistrationGrantDTO[]> {
    await this.assertRegistrationExists(applicationRegistrationId);

    const grants = await this.grantRepository.find({
      where: {
        applicationRegistrationId,
        ...(workspaceId === undefined ? {} : { workspaceId }),
      },
      relations: ['workspace'],
      order: { createdAt: 'ASC' },
    });

    return grants.map((grant) => ({
      id: grant.id,
      applicationRegistrationId: grant.applicationRegistrationId,
      workspaceId: grant.workspaceId,
      workspaceName: grant.workspace.displayName ?? null,
      workspaceSubdomain: grant.workspace.subdomain,
      grantedByUserId: grant.grantedByUserId,
      createdAt: grant.createdAt,
    }));
  }

  private async assertRegistrationExists(
    applicationRegistrationId: string,
  ): Promise<void> {
    if (
      !(await this.applicationRegistrationRepository.existsBy({
        id: applicationRegistrationId,
      }))
    ) {
      throw new ApplicationRegistrationException(
        `Application registration with id ${applicationRegistrationId} not found`,
        ApplicationRegistrationExceptionCode.APPLICATION_REGISTRATION_NOT_FOUND,
      );
    }
  }
}
