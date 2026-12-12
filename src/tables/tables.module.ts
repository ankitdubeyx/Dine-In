import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { QrGeneratorService } from './qr-generator.service';
import { TablesController } from './tables.controller';
import { TablesService } from './tables.service';

@Module({
  imports: [AuthModule],
  controllers: [TablesController],
  providers: [TablesService, QrGeneratorService],
  exports: [TablesService, QrGeneratorService],
})
export class TablesModule {}
