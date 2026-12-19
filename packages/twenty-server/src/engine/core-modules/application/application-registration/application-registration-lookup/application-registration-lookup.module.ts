import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApplicationRegistrationLookupService } from 'src/engine/core-modules/application/application-registration/application-registration-lookup/application-registration-lookup.service';
import { ApplicationRegistrationGrantEntity } from 'src/engine/core-modules/application/application-registration/application-registration-grant.entity';
import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApplicationRegistrationEntity,
      ApplicationRegistrationGrantEntity,
    ]),
  ],
  providers: [ApplicationRegistrationLookupService],
  exports: [ApplicationRegistrationLookupService],
})
export class ApplicationRegistrationLookupModule {}
