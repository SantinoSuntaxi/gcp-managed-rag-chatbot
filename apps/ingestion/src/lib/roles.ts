// Firestore no tiene enums; el rol es un string controlado a nivel de app.
export const ROLES = ["EDITOR", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export interface UserDoc {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  active: boolean;
  createdAt: FirebaseFirestore.Timestamp | Date;
}
