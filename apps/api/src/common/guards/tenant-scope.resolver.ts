/**
 * Resolves the owning hospital of a tenant-owned row. Implemented by
 * TenantScopeService (Prisma-backed). Kept in a separate file to avoid a
 * circular import between the guard and its implementation.
 */
export abstract class TenantScopeResolver {
  abstract hospitalIdOf(entity: string, id: string): Promise<string | null>;
}
