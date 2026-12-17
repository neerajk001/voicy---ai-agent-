export interface UserRecord {
  id: string;
  clerkId: string;
}

export interface UserRepository {
  upsertByClerkId(clerkId: string): Promise<UserRecord>;
  exportOwnerData(ownerId: string): Promise<unknown | null>;
  deleteOwner(ownerId: string): Promise<boolean>;
  deleteByClerkId(clerkId: string): Promise<void>;
}
