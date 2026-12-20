import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { authService } from '@/services/authService'

import { AuthContext } from './useAuth'
import type {
  AuthContextType,
  AuthUser,
  LoginPayload,
  RegisterPayload,
} from './auth-types'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [csrfToken, setCsrfToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const currentUser = await authService.getCurrentUser()
      const token = await authService.getCsrfToken()

      setUser(currentUser)
      setCsrfToken(token)

      return true
    } catch {
      setUser(null)
      setCsrfToken(null)

      return false
    } finally {
      setIsLoading(false)
    }
  }, [])

  const login = useCallback(async (payload: LoginPayload) => {
    const response = await authService.login(payload)

    setUser(response.user)
    setCsrfToken(response.csrf_token)
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    const response = await authService.register(payload)

    setUser(response.user)
    setCsrfToken(response.csrf_token)
  }, [])

  const logout = useCallback(async () => {
    if (!csrfToken) {
      throw new Error('A valid CSRF token is required to log out.')
    }

    await authService.logout(csrfToken)

    setUser(null)
    setCsrfToken(null)
  }, [csrfToken])

  useEffect(() => {
  void Promise.resolve().then(refreshSession)
}, [refreshSession])

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      csrfToken,
      isAuthenticated: user !== null,
      isLoading,
      login,
      register,
      logout,
      refreshSession,
    }),
    [
      user,
      csrfToken,
      isLoading,
      login,
      register,
      logout,
      refreshSession,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}