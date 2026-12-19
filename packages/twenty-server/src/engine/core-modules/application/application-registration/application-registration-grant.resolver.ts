import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { AdminResolver } from 'src/engine/api/graphql/graphql-config/decorators/admin-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { ApplicationRegistrationGrantService } from 'src/engine/core-modules/application/application-registration/application-registration-grant.service';
import { ApplicationRegistrationExceptionFilter } from 'src/engine/core-modules/application/application-registration/application-registration-exception-filter';
import { ApplicationRegistrationAccessDTO } from 'src/engine/core-modules/application/application-registration/dtos/application-registration-access.dto';
import { ApplicationRegistrationGrantDTO } from 'src/engine/core-modules/application/application-registration/dtos/application-registration-grant.dto';
import { ApplicationRegistrationAvailability } from 'src/engine/core-modules/application/application-registration/enums/application-registration-availability.enum';
import { AuthGraphqlApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-graphql-api-exception.filter';
import { type AuthContextUser } from 'src/engine/core-modules/auth/types/auth-context.type';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { AuthUser } from 'src/engine/decorators/auth/auth-user.decorator';
import { AdminPanelGuard } from 'src/engine/guards/admin-panel-guard';
import { AuthPrincipalGuard } from 'src/engine/guards/auth-principal.guard';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';

@UsePipes(ResolverValidationPipe)
@AdminResolver()
@UseFilters(
  ApplicationRegistrationExceptionFilter,
  AuthGraphqlApiExceptionFilter,
  PreventNestToAutoLogGraphqlErrorsFilter,
)
@UseGuards(
  AuthPrincipalGuard({
    userSession: {
      standard: true,
      impersonated: false,
      playground: true,
      workspaceAgnostic: false,
    },
    apiKey: false,
    oauthClient: false,
    application: false,
  }),
  AdminPanelGuard,
  NoPermissionGuard,
)
export class ApplicationRegistrationGrantResolver {
  constructor(
    private readonly applicationRegistrationGrantService: ApplicationRegistrationGrantService,
  ) {}

  @Mutation(() => ApplicationRegistrationAccessDTO)
  async setApplicationRegistrationAvailability(
    @Args('applicationRegistrationId', { type: () => UUIDScalarType })
    applicationRegistrationId: string,
    @Args('availability', { type: () => ApplicationRegistrationAvailability })
    availability: ApplicationRegistrationAvailability,
    @AuthUser() actor: AuthContextUser,
  ): Promise<ApplicationRegistrationAccessDTO> {
    return this.applicationRegistrationGrantService.setAvailability({
      applicationRegistrationId,
      availability,
      updatedByUserId: actor.id,
    });
  }

  @Query(() => ApplicationRegistrationAccessDTO)
  async findApplicationRegistrationAvailability(
    @Args('applicationRegistrationId', { type: () => UUIDScalarType })
    applicationRegistrationId: string,
  ): Promise<ApplicationRegistrationAccessDTO> {
    return this.applicationRegistrationGrantService.findAvailability(
      applicationRegistrationId,
    );
  }

  @Mutation(() => ApplicationRegistrationGrantDTO)
  async grantApplicationRegistrationToWorkspace(
    @Args('applicationRegistrationId', { type: () => UUIDScalarType })
    applicationRegistrationId: string,
    @Args('workspaceId', { type: () => UUIDScalarType })
    workspaceId: string,
    @AuthUser() actor: AuthContextUser,
  ): Promise<ApplicationRegistrationGrantDTO> {
    return this.applicationRegistrationGrantService.grant({
      applicationRegistrationId,
      workspaceId,
      grantedByUserId: actor.id,
    });
  }

  @Mutation(() => Boolean)
  async revokeApplicationRegistrationFromWorkspace(
    @Args('applicationRegistrationId', { type: () => UUIDScalarType })
    applicationRegistrationId: string,
    @Args('workspaceId', { type: () => UUIDScalarType })
    workspaceId: string,
  ): Promise<boolean> {
    return this.applicationRegistrationGrantService.revoke({
      applicationRegistrationId,
      workspaceId,
    });
  }

  @Query(() => [ApplicationRegistrationGrantDTO])
  async findApplicationRegistrationGrants(
    @Args('applicationRegistrationId', { type: () => UUIDScalarType })
    applicationRegistrationId: string,
  ): Promise<ApplicationRegistrationGrantDTO[]> {
    return this.applicationRegistrationGrantService.findGrants({
      applicationRegistrationId,
    });
  }
}
