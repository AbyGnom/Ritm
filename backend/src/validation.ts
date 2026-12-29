import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
export function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues[0]?.message || 'Проверьте данные.');
  return result.data;
}
export const uuid = z.string().uuid('Некорректный идентификатор.');
export const name = z.string().trim().min(1,'Введите имя.').max(40,'Имя не должно быть длиннее 40 символов.');
export const nameKey = (value: string) => value.normalize('NFC').trim().toLowerCase();
