import { UseFilters, UseGuards } from '@nestjs/common';
import { Args, Query } from '@nestjs/graphql';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { AuthGraphqlApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-graphql-api-exception.filter';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthUserWorkspaceId } from 'src/engine/decorators/auth/auth-user-workspace-id.decorator';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { AuthPrincipalGuard } from 'src/engine/guards/auth-principal.guard';
import { NoPermissionGuard } from 'src/engine/guards/no-permission.guard';
import { ViewContractBannerDTO } from 'src/engine/metadata-modules/view/dtos/view-contract-banner.dto';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { ViewGraphqlApiExceptionFilter } from 'src/engine/metadata-modules/view/utils/view-graphql-api-exception.filter';

// Apart from ViewContractResolver because every member who sees a team view gets
// its banner, with or without the VIEWS permission
@MetadataResolver(() => ViewContractBannerDTO)
@UseFilters(ViewGraphqlApiExceptionFilter, AuthGraphqlApiExceptionFilter)
@UseGuards(
  AuthPrincipalGuard({
    userSession: {
      standard: true,
      impersonated: true,
      playground: true,
      workspaceAgnostic: false,
    },
    apiKey: false,
    oauthClient: false,
    application: false,
  }),
)
export class ViewContractBannerResolver {
  constructor(private readonly viewContractService: ViewContractService) {}

  @Query(() => ViewContractBannerDTO, { nullable: true })
  @UseGuards(NoPermissionGuard)
  async viewContractBanner(
    @Args('viewId', { type: () => UUIDScalarType }) viewId: string,
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId() userWorkspaceId: string,
  ): Promise<ViewContractBannerDTO | null> {
    return this.viewContractService.findBanner(viewId, {
      workspaceId,
      userWorkspaceId,
    });
  }
}
