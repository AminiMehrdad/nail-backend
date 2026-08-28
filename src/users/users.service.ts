import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UserRole } from '../auth/auth.constants';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateUserDto,
  UpdateUserDto,
  UserQueryDto,
} from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByPhoneNumber(phoneNumber: string) {
    return this.prisma.user.findUnique({
      where: { phoneNumber },
      include: { authCredential: true },
    });
  }

  async findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async createCustomer(dto: {
    phoneNumber: string;
    password: string;
    name: string;
  }) {
    return this.create({ ...dto, role: UserRole.CUSTOMER });
  }

  async create(dto: CreateUserDto) {
    try {
      const passwordHash = await bcrypt.hash(dto.password, 12);
      return await this.prisma.user.create({
        data: {
          phoneNumber: dto.phoneNumber,
          name: dto.name,
          role: dto.role,
          authCredential: { create: { passwordHash } },
        },
        select: {
          id: true,
          phoneNumber: true,
          name: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new ConflictException('Phone number is already registered');
      throw error;
    }
  }

  async list(query: UserQueryDto) {
    const where = {
      ...(query.role && { role: query.role }),
      ...(query.isActive !== undefined && { isActive: query.isActive }),
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' as const } },
          { phoneNumber: { contains: query.search } },
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          phoneNumber: true,
          name: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    };
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor: { id: string; role: UserRole },
  ) {
    const target = await this.findById(id);
    if (!target) throw new NotFoundException('User not found');
    if (
      dto.role === UserRole.SUPER_ADMIN ||
      target.role === UserRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Super-admin accounts cannot be changed here',
      );
    }
    if (dto.role === UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Only the super-admin can create or promote admins',
      );
    }
    if (
      id === actor.id &&
      (dto.isActive === false || (dto.role && dto.role !== actor.role))
    ) {
      throw new ForbiddenException(
        'You cannot deactivate or demote your own account',
      );
    }
    return this.prisma.user.update({
      where: { id },
      data: dto,
      select: {
        id: true,
        phoneNumber: true,
        name: true,
        role: true,
        isActive: true,
      },
    });
  }
}
