export interface UserRecord {
  id: string;
  clerkId: string;
}

export interface UserRepository {
  upsertByClerkId(clerkId: string): Promise<UserRecord>;
}
