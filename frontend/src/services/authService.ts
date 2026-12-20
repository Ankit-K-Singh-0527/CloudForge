import api from "./api";

import type { AuthUser } from "@/context/auth-types";

interface AuthResponse {
  message: string;
  user: AuthUser;
  csrf_token: string;
}

interface MessageResponse {
  message: string;
}

interface CurrentUserResponse {
  user: AuthUser;
}

interface CsrfResponse {
  csrf_token: string;
}

interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

interface ResetPasswordPayload {
  token: string;
  new_password: string;
}

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>("/auth/register", payload);
    return response.data;
  },

  async login(payload: LoginPayload): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>("/auth/login", payload);
    return response.data;
  },

  async logout(csrfToken: string): Promise<void> {
    await api.post(
      "/auth/logout",
      {},
      {
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      },
    );
  },

  async getCurrentUser(): Promise<AuthUser> {
    const response = await api.get<CurrentUserResponse>("/auth/me");
    return response.data.user;
  },

  async getCsrfToken(): Promise<string> {
    const response = await api.get<CsrfResponse>("/auth/csrf");
    return response.data.csrf_token;
  },

  async forgotPassword(email: string): Promise<MessageResponse> {
    const response = await api.post<MessageResponse>("/auth/forgot-password", {
      email,
    });
    return response.data;
  },

  async resetPassword(
    payload: ResetPasswordPayload,
  ): Promise<MessageResponse> {
    const response = await api.post<MessageResponse>(
      "/auth/reset-password",
      payload,
    );
    return response.data;
  },
};
