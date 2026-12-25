import { UseFilters, UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, registerEnumType } from '@nestjs/graphql';

import { PermissionFlagType } from 'twenty-shared/constants';
import { ViewVisibility } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { AuthGraphqlApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-graphql-api-exception.filter';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthUserWorkspaceId } from 'src/engine/decorators/auth/auth-user-workspace-id.decorator';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { AuthPrincipalGuard } from 'src/engine/guards/auth-principal.guard';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { PermissionsGraphqlApiExceptionFilter } from 'src/engine/metadata-modules/permissions/utils/permissions-graphql-api-exception.filter';
import {
  ViewContractEventInput,
  ViewContractGraphqlInput,
} from 'src/engine/metadata-modules/view/dtos/inputs/view-contract.input';
import { SetViewContractResultDTO } from 'src/engine/metadata-modules/view/dtos/set-view-contract-result.dto';
import { TeamViewContractDTO } from 'src/engine/metadata-modules/view/dtos/team-view-contract.dto';
import { ViewContractResponsibleOptionDTO } from 'src/engine/metadata-modules/view/dtos/view-contract-responsible-option.dto';
import { ViewContractDTO } from 'src/engine/metadata-modules/view/dtos/view-contract.dto';
import { ViewContractStatusFilter } from 'src/engine/metadata-modules/view/enums/view-contract-status-filter.enum';
import {
  ViewException,
  ViewExceptionCode,
} from 'src/engine/metadata-modules/view/exceptions/view.exception';
import { viewContractInputSchema } from 'src/engine/metadata-modules/view/schemas/view-contract-input.schema';
import { ViewContractResponsibleOptionService } from 'src/engine/metadata-modules/view/services/view-contract-responsible-option.service';
import { ViewContractService } from 'src/engine/metadata-modules/view/services/view-contract.service';
import { CompleteViewUpsertService } from 'src/engine/metadata-modules/view/tools/services/complete-view-upsert.service';
import { ViewToolAccessService } from 'src/engine/metadata-modules/view/tools/services/view-tool-access.service';
import { fromFlatViewToViewDto } from 'src/engine/metadata-modules/view/utils/from-flat-view-to-view-dto.util';
import { getViewContractArchiveReason } from 'src/engine/metadata-modules/view/utils/get-view-contract-archive-reason.util';
import { parseViewContractInputOrThrow } from 'src/engine/metadata-modules/view/utils/parse-view-contract-input-or-throw.util';
import { ViewGraphqlApiExceptionFilter } from 'src/engine/metadata-modules/view/utils/view-graphql-api-exception.filter';

registerEnumType(ViewContractStatusFilter, {
  name: 'ViewContractStatusFilter',
});

@MetadataResolver(() => ViewContractDTO)
@UseFilters(
  ViewGraphqlApiExceptionFilter,
  AuthGraphqlApiExceptionFilter,
  PermissionsGraphqlApiExceptionFilter,
)
@UseGuards(
  AuthPrincipalGuard({
    userSession: {
      standard: true,
      impersonated: true,
      playground: true,
      workspaceAgnostic: false,
    },
    apiKey: true,
    oauthClient: true,
    application: true,
  }),
  SettingsPermissionGuard(PermissionFlagType.VIEWS),
)
export class ViewContractResolver {
  constructor(
    private readonly viewContractService: ViewContractService,
    private readonly viewContractResponsibleOptionService: ViewContractResponsibleOptionService,
    private readonly viewToolAccessService: ViewToolAccessService,
    private readonly completeViewUpsertService: CompleteViewUpsertService,
  ) {}

  @Query(() => [TeamViewContractDTO])
  async viewContracts(
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId({ allowUndefined: true })
    userWorkspaceId: string | undefined,
    @Args('status', { type: () => ViewContractStatusFilter, nullable: true })
    status?: ViewContractStatusFilter,
    @Args('objectMetadataId', { type: () => UUIDScalarType, nullable: true })
    objectMetadataId?: string,
  ): Promise<TeamViewContractDTO[]> {
    const [teamViewContracts, archivedViewContracts] = await Promise.all([
      this.viewContractService.findTeamViewContracts({ workspaceId }),
      this.viewContractService.findArchivedViewContracts({
        workspaceId,
        userWorkspaceId,
      }),
    ]);

    return [...teamViewContracts, ...archivedViewContracts]
      .filter(
        ({ view, contract }) =>
          (!isDefined(status) ||
            (contract?.status ?? ViewContractStatusFilter.NONE) === status) &&
          (!isDefined(objectMetadataId) ||
            view.objectMetadataId === objectMetadataId),
      )
      .map(({ view, contract }) => ({
        view: fromFlatViewToViewDto(view),
        contract,
        archiveReason: getViewContractArchiveReason(contract),
      }));
  }

  @Query(() => ViewContractDTO, { nullable: true })
  async viewContract(
    @Args('viewId', { type: () => UUIDScalarType }) viewId: string,
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId({ allowUndefined: true })
    userWorkspaceId: string | undefined,
  ): Promise<ViewContractDTO | null> {
    const view = await this.viewToolAccessService.findViewEditableByUserOrThrow(
      { viewId, workspaceId, userWorkspaceId, operation: 'read' },
    );

    return this.viewContractService.findByViewId(view.id, { workspaceId });
  }

  @Query(() => [ViewContractResponsibleOptionDTO])
  async viewContractResponsibleOptions(
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId({ allowUndefined: true })
    userWorkspaceId: string | undefined,
  ): Promise<ViewContractResponsibleOptionDTO[]> {
    return this.viewContractResponsibleOptionService.findOptions(
      workspaceId,
      userWorkspaceId,
    );
  }

  @Query(() => [String], {
    description:
      'Events that would leave a contract incomplete, without saving it',
  })
  async viewContractMissingTriggers(
    @Args('events', { type: () => [ViewContractEventInput] })
    events: ViewContractEventInput[],
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId({ allowUndefined: true })
    userWorkspaceId: string | undefined,
  ): Promise<string[]> {
    const contract = parseViewContractInputOrThrow(viewContractInputSchema, {
      events,
    });

    const findMissingTriggers =
      await this.viewContractService.loadMissingTriggersFinder(workspaceId, {
        userWorkspaceId,
      });

    return findMissingTriggers(contract.events ?? []);
  }

  @Mutation(() => SetViewContractResultDTO)
  async setViewContract(
    @Args('viewId', { type: () => UUIDScalarType }) viewId: string,
    @Args('contract') contractInput: ViewContractGraphqlInput,
    @AuthWorkspace() { id: workspaceId }: WorkspaceEntity,
    @AuthUserWorkspaceId({ allowUndefined: true })
    userWorkspaceId: string | undefined,
    @Args('shouldPublish', {
      type: () => Boolean,
      defaultValue: false,
      description:
        'Also turns a personal view into a team view. If the contract cannot be saved, the view stays personal.',
    })
    shouldPublish: boolean,
  ): Promise<SetViewContractResultDTO> {
    const view = await this.viewToolAccessService.findViewEditableByUserOrThrow(
      { viewId, workspaceId, userWorkspaceId, operation: 'update' },
    );
    const contract = parseViewContractInputOrThrow(
      viewContractInputSchema,
      contractInput,
    );

    if (shouldPublish && view.visibility !== ViewVisibility.WORKSPACE) {
      await this.completeViewUpsertService.upsertCompleteView({
        workspaceId,
        userWorkspaceId,
        existingViewId: view.id,
        visibility: ViewVisibility.WORKSPACE,
        contract,
      });
    } else {
      await this.viewContractService.validateAndUpsert(view.id, contract, {
        workspaceId,
        userWorkspaceId,
      });
    }

    const savedContract = await this.viewContractService.findByViewId(view.id, {
      workspaceId,
    });

    if (!isDefined(savedContract)) {
      throw new ViewException(
        `Contract of view ${view.id} not found after saving it`,
        ViewExceptionCode.INTERNAL_SERVER_ERROR,
      );
    }

    const findMissingTriggers =
      await this.viewContractService.loadMissingTriggersFinder(workspaceId);

    return {
      contract: savedContract,
      missingTriggers: findMissingTriggers(savedContract.events),
    };
  }
}
