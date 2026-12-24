import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { ViewContractFreshnessService } from 'src/engine/metadata-modules/view/services/view-contract-freshness.service';
import { type UpdateMetadataEvent } from 'src/engine/workspace-manager/workspace-migration/workspace-migration-runner/types/metadata-event.type';

// App installs and upgrades change options without going through
// FieldMetadataService, which warns about the changes made by hand. Warning
// twice about the same change is harmless: the second one changes nothing.
@Injectable()
export class SelectOptionsChangeListener {
  constructor(
    private readonly viewContractFreshnessService: ViewContractFreshnessService,
  ) {}

  @OnEvent('metadata.fieldMetadata.updated')
  async handleUpdatedFields({
    workspaceId,
    events,
  }: {
    workspaceId: string;
    events: UpdateMetadataEvent<'fieldMetadata'>[];
  }): Promise<void> {
    for (const event of events) {
      if (!event.properties.updatedFields.includes('options')) {
        continue;
      }

      await this.viewContractFreshnessService.warnSelectOptionsChanged({
        workspaceId,
        before: event.properties.before,
        after: event.properties.after,
      });
    }
  }
}
