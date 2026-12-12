import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { SessionTokenGuard } from './guards/session-token.guard';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [AuthModule, RestaurantsModule],
  controllers: [SessionsController],
  providers: [SessionsService, SessionTokenGuard],
  exports: [SessionsService, SessionTokenGuard],
})
export class SessionsModule {}
