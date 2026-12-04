import { api } from "./api";
import type { User, UserRole } from "@/types";

interface AuthResponse { token: string; user: User }
export interface RegistrationResponse { verificationRequired: true; emailSent: boolean; message: string }
export interface RegistrationRequest {
  name: string; email: string; password: string; role: Exclude<UserRole, "admin">;
  phone?: string; companyName?: string; companyWebsite?: string; website?: string;
}

export const registerRequest = (d: RegistrationRequest) =>
  api.post<RegistrationResponse>("/auth/register", d).then((r) => r.data);
export const loginRequest = (d: { email: string; password: string }) => api.post<AuthResponse>("/auth/login", d).then((r) => r.data);
export const meRequest = () => api.get<{ user: User }>("/auth/me").then((r) => r.data.user);
export const logoutRequest = () => api.post("/auth/logout").catch(() => undefined);
export const forgotPasswordRequest = (email: string) => api.post<{ message: string }>("/auth/forgot-password", { email }).then((r) => r.data);
export const resetPasswordRequest = (token: string, password: string) => api.post<{ message: string }>("/auth/reset-password", { token, password }).then((r) => r.data);
export const verifyEmailRequest = (token: string) => api.post<{ status: "verified"; message: string }>("/auth/verify-email", { token }).then((r) => r.data);
export const resendVerificationRequest = (email: string) => api.post<{ message: string }>("/auth/resend-verification", { email }).then((r) => r.data);
export const changePasswordRequest = (d: { currentPassword: string; newPassword: string }) =>
  api.put<{ token: string }>("/auth/change-password", d).then((r) => r.data);
export const updateProfileRequest = (payload: unknown) => api.put<{ user: User }>("/users/me", payload).then((r) => r.data.user);
export const uploadProfilePhotoRequest = (file: File) => {
  const form = new FormData();
  form.append("photo", file);
  return api.put<{ user: User }>("/users/me/photo", form, { timeout: 30000 }).then((r) => r.data.user);
};
export const profilePhotoRequest = () => api.get<Blob>("/users/me/photo", { responseType: "blob" }).then((r) => r.data);
export const deleteProfilePhotoRequest = () => api.delete<{ user: User }>("/users/me/photo").then((r) => r.data.user);
