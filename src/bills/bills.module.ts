import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SessionsModule } from '../sessions/sessions.module';
import { BillPdfService } from './bill-pdf.service';
import { BillsController } from './bills.controller';
import { BillsService } from './bills.service';

@Module({
  imports: [AuthModule, SessionsModule],
  controllers: [BillsController],
  providers: [BillsService, BillPdfService],
  exports: [BillsService, BillPdfService],
})
export class BillsModule {}
