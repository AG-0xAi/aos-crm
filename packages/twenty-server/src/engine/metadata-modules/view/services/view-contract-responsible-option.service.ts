import { Injectable } from '@nestjs/common';

import { isDefined } from 'twenty-shared/utils';

import { type ViewContractResponsibleOptionDTO } from 'src/engine/metadata-modules/view/dtos/view-contract-responsible-option.dto';
import { ViewContractResponsibleType } from 'src/engine/metadata-modules/view/enums/view-contract-responsible-type.enum';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

@Injectable()
export class ViewContractResponsibleOptionService {
  constructor(private readonly workspaceCacheService: WorkspaceCacheService) {}

  async findOptions(
    workspaceId: string,
  ): Promise<ViewContractResponsibleOptionDTO[]> {
    const {
      flatAgentMaps,
      flatSkillMaps,
      flatWorkflowMaps,
      workflowAutomatedTriggerMaps,
    } = await this.workspaceCacheService.getOrRecompute(workspaceId, [
      'flatAgentMaps',
      'flatSkillMaps',
      'flatWorkflowMaps',
      'workflowAutomatedTriggerMaps',
    ]);
    const workflowIdsWithActiveTrigger = new Set(
      Object.values(workflowAutomatedTriggerMaps.byWorkflowId).map(
        ({ workflowId }) => workflowId,
      ),
    );

    // System agents and workflows back other features, nobody maintains a view
    // with them
    const agentOptions = Object.values(flatAgentMaps.byUniversalIdentifier)
      .filter(isDefined)
      .filter(({ isSystem, deletedAt }) => !isSystem && !isDefined(deletedAt))
      .map(({ id, name, label, triggers }) => ({
        type: ViewContractResponsibleType.AGENT,
        id,
        workspaceWorkflowId: null,
        name,
        label,
        hasActiveTrigger: triggers.some(({ isActive }) => isActive),
      }));
    const workflowOptions = Object.values(
      flatWorkflowMaps.byUniversalIdentifier,
    )
      .filter(isDefined)
      .filter(({ isSystem }) => !isSystem)
      .map(({ id, name, workspaceWorkflowId }) => ({
        type: ViewContractResponsibleType.WORKFLOW,
        id,
        workspaceWorkflowId,
        name: name ?? '',
        label: name ?? '',
        hasActiveTrigger: workflowIdsWithActiveTrigger.has(id),
      }));
    const skillOptions = Object.values(flatSkillMaps.byUniversalIdentifier)
      .filter(isDefined)
      .filter(({ isActive }) => isActive)
      .map(({ id, name, label }) => ({
        type: ViewContractResponsibleType.SKILL,
        id,
        workspaceWorkflowId: null,
        name,
        label,
        hasActiveTrigger: false,
      }));

    return [...agentOptions, ...workflowOptions, ...skillOptions].sort(
      (optionA, optionB) => optionA.label.localeCompare(optionB.label),
    );
  }
}
