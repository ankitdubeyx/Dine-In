import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole, TableSession } from '@prisma/client';
import type { Observable } from 'rxjs';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { RealtimeService } from '../realtime/realtime.service';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';
import { CurrentSession } from './decorators/current-session.decorator';
import {
  CloseSessionDto,
  MergeTablesDto,
  MoveSessionDto,
  OpenSessionDto,
  ResolveTableDto,
} from './dto/session.dto';
import { SessionTokenGuard } from './guards/session-token.guard';
import { SessionsService } from './sessions.service';

@ApiTags('Sessions')
@Controller()
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'resolve_table', limit: 20, windowSeconds: 60, scope: 'ip' })
  @Post('r/:slug/resolve-table')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resolve table number (e.g. 4 or T4) from universal /r/:slug entry to its QR token',
  })
  resolveTable(@Param('slug') slug: string, @Body() dto: ResolveTableDto) {
    return this.sessionsService.resolveTableByNumber(slug, dto.tableNumber);
  }

  @Get('r/:slug/t/:qrToken')
  @ApiOperation({
    summary:
      'Customer QR scan entry: returns restaurant/table info and creates or joins a table session',
  })
  scanQr(
    @Param('slug') slug: string,
    @Param('qrToken') qrToken: string,
  ) {
    return this.sessionsService.handleQrScan(slug, qrToken);
  }

  @UseGuards(SessionTokenGuard)
  @Sse('sessions/:id/events')
  @ApiSecurity('session-token')
  @ApiHeader({ name: 'Last-Event-ID', required: false })
  @ApiQuery({
    name: 'token',
    required: false,
    description: 'Session token fallback for browser EventSource',
  })
  @ApiOperation({
    summary: 'Customer SSE stream for session order & bill updates',
  })
  customerEvents(
    @CurrentSession() session: TableSession,
    @Headers('last-event-id') lastEventIdHeader?: string,
    @Query('lastEventId') lastEventIdQuery?: string,
  ): Observable<MessageEvent> {
    const lastId = lastEventIdHeader ?? lastEventIdQuery;
    return this.realtimeService.subscribeSession(session.id, lastId);
  }

  @UseGuards(SessionTokenGuard)
  @Get('sessions/:id/events/poll')
  @ApiSecurity('session-token')
  @ApiQuery({ name: 'afterEventId', required: false })
  @ApiOperation({ summary: 'Polling fallback for customer session events' })
  pollCustomerEvents(
    @CurrentSession() session: TableSession,
    @Query('afterEventId') afterEventId?: string,
  ) {
    return this.realtimeService.pollSession(session.id, afterEventId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('tables/:id/open-session')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff manually opens an active session on a table' })
  openSession(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) tableId: string,
    @Body() dto: OpenSessionDto,
  ) {
    return this.sessionsService.openTableSession(
      staff.restaurantId,
      staff.id,
      tableId,
      dto.notes,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('sessions/:id/close')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Close table session and optionally rotate QR token',
  })
  closeSession(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: CloseSessionDto,
  ) {
    return this.sessionsService.closeSession(
      staff.restaurantId,
      staff.id,
      staff.role,
      sessionId,
      dto.force ?? false,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('tables/:id/move-session')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Move an open session to another free table' })
  moveSession(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) fromTableId: string,
    @Body() dto: MoveSessionDto,
  ) {
    return this.sessionsService.moveSession(
      staff.restaurantId,
      staff.id,
      fromTableId,
      dto.targetTableId,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('tables/merge')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Merge a table/session into a target session' })
  mergeTables(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: MergeTablesDto,
  ) {
    const sourceTableIds = dto.sourceTableIds?.length
      ? dto.sourceTableIds
      : dto.sourceTableId
        ? [dto.sourceTableId]
        : [];
    return this.sessionsService.mergeTables(
      staff.restaurantId,
      staff.id,
      sourceTableIds,
      dto.targetSessionId,
    );
  }
}
