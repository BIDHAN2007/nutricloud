import { z } from 'zod';

export const ZodGoogleLogin = z.object({
  idToken: z.string().min(20, 'Google ID token required'),
});

export type GoogleLoginInput = z.infer<typeof ZodGoogleLogin>;
