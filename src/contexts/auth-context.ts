/**
 * Auth Context object + type.
 *
 * Kept separate from AuthContext.tsx so that the provider file only exports
 * components (required for React Fast Refresh).
 */

import { createContext } from "react";
import type { User } from "firebase/auth";
import type { Profile } from "../types/firestore";

/** A signup failure; `field` names the form field it's about, when known. */
export type SignupError = Error & { field?: "inviteCode" | "displayName" | "email" | "password" };

export interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isAdmin: boolean;
  signUp: (
    email: string,
    password: string,
    displayName: string,
    inviteCode: string,
  ) => Promise<{ error: SignupError | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updateProfile: (
    updates: Partial<Profile>,
  ) => Promise<{ error: Error | null }>;
  updateEmail: (
    newEmail: string,
    currentPassword: string,
  ) => Promise<{ error: Error | null }>;
  updatePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ error: Error | null }>;
  resendVerificationEmail: () => Promise<{ error: Error | null }>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  refreshProfile: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined,
);
