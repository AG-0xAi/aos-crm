import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { isDefined } from 'twenty-shared/utils';
import { Repository } from 'typeorm';

import { ApplicationRegistrationAccessEntity } from 'src/engine/core-modules/application/application-registration/application-registration-access.entity';
import { ApplicationRegistrationGrantEntity } from 'src/engine/core-modules/application/application-registration/application-registration-grant.entity';
import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import {
  ApplicationRegistrationException,
  ApplicationRegistrationExceptionCode,
} from 'src/engine/core-modules/application/application-registration/application-registration.exception';
import { type ApplicationRegistrationAccessDTO } from 'src/engine/core-modules/application/application-registration/dtos/application-registration-access.dto';
import { type ApplicationRegistrationGrantDTO } from 'src/engine/core-modules/application/application-registration/dtos/application-registration-grant.dto';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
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
    // Access rows are instance-wide and read by registration, not owned by a workspace
    // eslint-disable-next-line twenty/prefer-workspace-scoped-repository
    @InjectRepository(ApplicationRegistrationAccessEntity)
    private readonly accessRepository: Repository<ApplicationRegistrationAccessEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
  ) {}

  async setAvailability({
    applicationRegistrationId,
    availability,
    updatedByUserId,
  }: {
    applicationRegistrationId: string;
    availability: ApplicationRegistrationAvailability;
    updatedByUserId: string | null;
  }): Promise<ApplicationRegistrationAccessDTO> {
    const registration = await this.applicationRegistrationRepository.findOne({
      select: ['id', 'sourceType'],
      where: { id: applicationRegistrationId },
    });

    if (registration === null) {
      throw new ApplicationRegistrationException(
        `Application registration with id ${applicationRegistrationId} not found`,
        ApplicationRegistrationExceptionCode.APPLICATION_REGISTRATION_NOT_FOUND,
      );
    }

    if (
      registration.sourceType ===
        ApplicationRegistrationSourceType.OAUTH_ONLY &&
      availability !== ApplicationRegistrationAvailability.ALL
    ) {
      throw new ApplicationRegistrationException(
        `Availability ${availability} has no effect on an OAuth-only registration: it installs no code and any user can authorize it`,
        ApplicationRegistrationExceptionCode.INVALID_INPUT,
      );
    }

    await this.accessRepository.upsert(
      { applicationRegistrationId, availability, updatedByUserId },
      ['applicationRegistrationId'],
    );

    return { applicationRegistrationId, availability, updatedByUserId };
  }

  async findAvailability(
    applicationRegistrationId: string,
  ): Promise<ApplicationRegistrationAccessDTO> {
    const registration = await this.applicationRegistrationRepository.findOne({
      select: ['id', 'isListed'],
      where: { id: applicationRegistrationId },
    });

    if (registration === null) {
      throw new ApplicationRegistrationException(
        `Application registration with id ${applicationRegistrationId} not found`,
        ApplicationRegistrationExceptionCode.APPLICATION_REGISTRATION_NOT_FOUND,
      );
    }

    const access = await this.accessRepository.findOneBy({
      applicationRegistrationId,
    });

    return {
      applicationRegistrationId,
      availability:
        access?.availability ??
        (registration.isListed
          ? ApplicationRegistrationAvailability.ALL
          : ApplicationRegistrationAvailability.NONE),
      updatedByUserId: access?.updatedByUserId ?? null,
    };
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

    // The relation is null for a soft-deleted workspace: its grant row outlives it
    return grants
      .filter((grant) => isDefined(grant.workspace))
      .map((grant) => ({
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
