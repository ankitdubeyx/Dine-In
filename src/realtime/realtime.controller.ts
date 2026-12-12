import {
  Controller,
  Get,
  Headers,
  MessageEvent,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import type { Observable } from 'rxjs';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { RealtimeService } from './realtime.service';

@ApiTags('Realtime')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  StaffRole.owner,
  StaffRole.manager,
  StaffRole.waiter,
  StaffRole.kitchen,
)
@Controller('realtime/staff')
export class RealtimeController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Sse('events')
  @ApiOperation({
    summary:
      'Staff & Kitchen SSE stream (supports Last-Event-ID reconnect and ?accessToken=...)',
  })
  @ApiHeader({ name: 'Last-Event-ID', required: false })
  staffEvents(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Headers('last-event-id') lastEventIdHeader?: string,
    @Query('lastEventId') lastEventIdQuery?: string,
  ): Observable<MessageEvent> {
    const lastId = lastEventIdHeader ?? lastEventIdQuery;
    return this.realtimeService.subscribeStaff(staff.restaurantId, lastId);
  }

  @Get('poll')
  @ApiQuery({ name: 'afterEventId', required: false })
  @ApiOperation({ summary: 'Polling fallback for staff realtime events' })
  pollStaff(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query('afterEventId') afterEventId?: string,
  ) {
    return this.realtimeService.pollStaff(staff.restaurantId, afterEventId);
  }
}
