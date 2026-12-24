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

    // The server accepts system agents, system workflows and inactive skills, so
    // they are listed to name them in a saved contract, but not to be chosen
    const agentOptions = Object.values(flatAgentMaps.byUniversalIdentifier)
      .filter(isDefined)
      .filter(({ deletedAt }) => !isDefined(deletedAt))
      .map(({ id, name, label, triggers, isSystem }) => ({
        type: ViewContractResponsibleType.AGENT,
        id,
        workspaceWorkflowId: null,
        name,
        label,
        hasActiveTrigger: triggers.some(({ isActive }) => isActive),
        isSelectable: !isSystem,
      }));
    const workflowOptions = Object.values(
      flatWorkflowMaps.byUniversalIdentifier,
    )
      .filter(isDefined)
      .map(({ id, name, workspaceWorkflowId, isSystem }) => ({
        type: ViewContractResponsibleType.WORKFLOW,
        id,
        workspaceWorkflowId,
        name: name ?? '',
        label: name ?? '',
        hasActiveTrigger: workflowIdsWithActiveTrigger.has(id),
        isSelectable: !isSystem,
      }));
    const skillOptions = Object.values(flatSkillMaps.byUniversalIdentifier)
      .filter(isDefined)
      .map(({ id, name, label, isActive }) => ({
        type: ViewContractResponsibleType.SKILL,
        id,
        workspaceWorkflowId: null,
        name,
        label,
        hasActiveTrigger: false,
        isSelectable: isActive,
      }));

    return [...agentOptions, ...workflowOptions, ...skillOptions].sort(
      (optionA, optionB) =>
        Number(optionB.isSelectable) - Number(optionA.isSelectable) ||
        optionA.label.localeCompare(optionB.label),
    );
  }
}
