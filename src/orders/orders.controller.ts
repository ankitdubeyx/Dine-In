import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole, TableSession } from '@prisma/client';
import type { Response } from 'express';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';
import { CurrentSession } from '../sessions/decorators/current-session.decorator';
import { SessionTokenGuard } from '../sessions/guards/session-token.guard';
import {
  CancelOrderDto,
  ListOrdersQueryDto,
  PlaceOrderDto,
  RejectOrderDto,
  StaffCreateOrderDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @UseGuards(SessionTokenGuard, RateLimitGuard)
  @RateLimit({
    keyPrefix: 'order_place',
    limit: 15,
    ipLimit: 30,
    windowSeconds: 60,
    scope: 'ip_and_session',
  })
  @Post('sessions/:id/orders')
  @ApiSecurity('session-token')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Client-generated UUID to prevent duplicate orders on retries',
  })
  @ApiOperation({
    summary: 'Customer places an order round (server-side pricing & availability)',
  })
  placeCustomerOrder(
    @CurrentSession() session: TableSession,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: PlaceOrderDto,
  ) {
    return this.ordersService.placeCustomerOrder(session, dto, idempotencyKey);
  }

  @UseGuards(SessionTokenGuard)
  @Get('sessions/:id/orders')
  @ApiSecurity('session-token')
  @ApiOperation({ summary: 'List all orders for the current table session' })
  listSessionOrders(@CurrentSession() session: TableSession) {
    return this.ordersService.listSessionOrders(session.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('orders')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff list/filter orders' })
  listStaffOrders(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query() query: ListOrdersQueryDto,
  ) {
    return this.ordersService.listStaffOrders(
      staff.restaurantId,
      query,
      staff.role !== StaffRole.kitchen,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('orders')
  @ApiBearerAuth('bearer')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Staff places an order on behalf of a customer' })
  placeStaffOrder(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: StaffCreateOrderDto,
  ) {
    return this.ordersService.placeStaffOrder(staff, dto, idempotencyKey);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Post('orders/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Accept a placed order (activates pending session)' })
  acceptOrder(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.acceptOrder(staff.restaurantId, staff.id, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Post('orders/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Reject a placed order with a reason' })
  rejectOrder(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectOrderDto,
  ) {
    return this.ordersService.rejectOrder(
      staff.restaurantId,
      staff.id,
      id,
      dto.reason,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Patch('orders/:id/status')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Transition order to preparing or served' })
  updateStatus(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(
      staff.restaurantId,
      staff.id,
      id,
      dto.status,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Post('orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff-only order cancellation (placed/accepted/preparing)' })
  cancelOrder(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
  ) {
    return this.ordersService.cancelOrder(
      staff.restaurantId,
      staff.id,
      id,
      dto.reason,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('orders/:id/kot')
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Thermal-printer-friendly Kitchen Order Ticket (plain text)',
  })
  async getKot(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const text = await this.ordersService.getOrderKot(staff.restaurantId, id);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(text);
  }
}
