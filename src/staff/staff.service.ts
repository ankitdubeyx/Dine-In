import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StaffRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { PasswordService } from '../auth/password.service';
import { normalizeIndianPhone } from '../common/utils/phone.util';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateStaffDto,
  ResetStaffPasswordDto,
  UpdateStaffDto,
} from './dto/staff.dto';

const SAFE_STAFF_SELECT = {
  id: true,
  restaurantId: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  otpEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly auditService: AuditService,
  ) {}

  async list(restaurantId: string) {
    return this.prisma.staffUser.findMany({
      where: { restaurantId },
      select: SAFE_STAFF_SELECT,
      orderBy: [{ createdAt: 'asc' }],
    });
  }

  async create(actor: AuthenticatedStaff, dto: CreateStaffDto) {
    if (dto.role === StaffRole.owner && actor.role !== StaffRole.owner) {
      throw new ForbiddenException('Only an owner can create another owner');
    }

    const email = dto.email ? dto.email.trim().toLowerCase() : null;
    const phone = this.parseOptionalPhone(dto.phone);

    if (!email && !phone) {
      throw new BadRequestException(
        'At least one of email or phone must be provided',
      );
    }

    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.staffUser.create({
          data: {
            restaurantId: actor.restaurantId,
            name: dto.name.trim(),
            email,
            phone,
            passwordHash,
            role: dto.role,
            isActive: true,
          },
          select: SAFE_STAFF_SELECT,
        });

        await this.auditService.log(
          {
            restaurantId: actor.restaurantId,
            actorId: actor.id,
            action: 'staff.create',
            entity: 'staff_user',
            entityId: created.id,
            after: {
              name: created.name,
              email: created.email,
              phone: created.phone,
              role: created.role,
            },
          },
          tx,
        );

        return created;
      });
    } catch (err) {
      this.handlePrismaConflict(err);
    }
  }

  async update(actor: AuthenticatedStaff, staffId: string, dto: UpdateStaffDto) {
    const existing = await this.prisma.staffUser.findFirst({
      where: { id: staffId, restaurantId: actor.restaurantId },
      select: SAFE_STAFF_SELECT,
    });

    if (!existing) {
      throw new NotFoundException('Staff user not found');
    }

    if (existing.role === StaffRole.owner && actor.role !== StaffRole.owner) {
      throw new ForbiddenException('Managers cannot modify an owner account');
    }

    if (dto.role === StaffRole.owner && actor.role !== StaffRole.owner) {
      throw new ForbiddenException('Only an owner can assign the owner role');
    }

    if (staffId === actor.id && dto.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const email =
      dto.email !== undefined
        ? dto.email
          ? dto.email.trim().toLowerCase()
          : null
        : existing.email;

    const phone =
      dto.phone !== undefined
        ? dto.phone
          ? this.parseOptionalPhone(dto.phone)
          : null
        : existing.phone;

    if (!email && !phone) {
      throw new BadRequestException(
        'Staff user must retain at least an email or a phone number',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.staffUser.update({
          where: { id: staffId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.email !== undefined ? { email } : {}),
            ...(dto.phone !== undefined ? { phone } : {}),
            ...(dto.role !== undefined ? { role: dto.role } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
          select: SAFE_STAFF_SELECT,
        });

        if (dto.isActive === false) {
          await tx.staffRefreshToken.updateMany({
            where: { staffUserId: staffId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        await this.auditService.log(
          {
            restaurantId: actor.restaurantId,
            actorId: actor.id,
            action: 'staff.update',
            entity: 'staff_user',
            entityId: staffId,
            before: {
              name: existing.name,
              role: existing.role,
              isActive: existing.isActive,
            },
            after: {
              name: updated.name,
              role: updated.role,
              isActive: updated.isActive,
            },
          },
          tx,
        );

        return updated;
      });
    } catch (err) {
      this.handlePrismaConflict(err);
    }
  }

  async resetPassword(
    actor: AuthenticatedStaff,
    staffId: string,
    dto: ResetStaffPasswordDto,
  ): Promise<void> {
    const existing = await this.prisma.staffUser.findFirst({
      where: { id: staffId, restaurantId: actor.restaurantId },
      select: { id: true, role: true },
    });

    if (!existing) {
      throw new NotFoundException('Staff user not found');
    }

    if (existing.role === StaffRole.owner && actor.role !== StaffRole.owner) {
      throw new ForbiddenException(
        'Managers cannot reset an owner account password',
      );
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.staffUser.update({
        where: { id: staffId },
        data: { passwordHash },
      });

      await tx.staffRefreshToken.updateMany({
        where: { staffUserId: staffId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.log(
        {
          restaurantId: actor.restaurantId,
          actorId: actor.id,
          action: 'staff.password_reset',
          entity: 'staff_user',
          entityId: staffId,
        },
        tx,
      );
    });
  }

  private parseOptionalPhone(raw: string | undefined): string | null {
    if (!raw || raw.trim() === '') {
      return null;
    }
    const normalized = normalizeIndianPhone(raw);
    if (!normalized) {
      throw new BadRequestException(
        'Phone must be a valid Indian mobile number (E.164 or 10-digit)',
      );
    }
    return normalized;
  }

  private handlePrismaConflict(err: unknown): never {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new ConflictException(
        'A staff user with that email or phone already exists in this restaurant',
      );
    }
    throw err;
  }
}
