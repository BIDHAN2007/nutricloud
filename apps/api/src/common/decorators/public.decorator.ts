import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'nutricloud:isPublic';

/** Marks a route as unauthenticated (login, OTP, health, docs). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
