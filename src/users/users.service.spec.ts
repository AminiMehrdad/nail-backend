import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';
describe('UsersService protections', () => {
  it('prevents self-deactivation', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'admin', role: UserRole.ADMIN }),
      },
    };
    const service = new UsersService(prisma as unknown as PrismaService);
    await expect(
      service.update(
        'admin',
        { isActive: false },
        { id: 'admin', role: UserRole.ADMIN },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('protects the super-admin from normal edits', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'root', role: UserRole.SUPER_ADMIN }),
      },
    };
    const service = new UsersService(prisma as unknown as PrismaService);
    await expect(
      service.update(
        'root',
        { name: 'Changed' },
        { id: 'admin', role: UserRole.ADMIN },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
