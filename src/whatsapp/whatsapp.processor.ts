import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  type SendBillJobPayload,
  WHATSAPP_QUEUE_NAME,
} from './whatsapp-provider.interface';
import { WhatsappService } from './whatsapp.service';

@Processor(WHATSAPP_QUEUE_NAME)
export class WhatsappProcessor extends WorkerHost {
  constructor(private readonly whatsappService: WhatsappService) {
    super();
  }

  async process(job: Job<SendBillJobPayload>): Promise<void> {
    if (job.name === 'send-bill') {
      await this.whatsappService.processSendBillJob(job.data);
    }
  }
}
