import { Navigate, Outlet, Route, Routes } from 'react-router'

import AppShell from '@/components/layout/AppShell'
import AuthGuard from '@/components/auth/AuthGuard'
import DashboardPage from '@/pages/DashboardPage'
import ProjectsPage from '@/pages/ProjectsPage'
import DeploymentsPage from '@/pages/DeploymentsPage'
import SettingsPage from '@/pages/SettingsPage'
import NotFoundPage from '@/pages/NotFoundPage'
import LandingPage from '@/pages/public/LandingPage'
import LoginPage from '@/pages/public/LoginPage'
import RegisterPage from '@/pages/public/RegisterPage'
import AuthCallbackPage from '@/pages/public/AuthCallbackPage'
import GuestGuard from '@/components/auth/GuestGuard'
import ProfilePage from '@/pages/ProfilePage'
import ForgotPasswordPage from '@/pages/public/ForgotPasswordPage'
import ResetPasswordPage from '@/pages/public/ResetPasswordPage'
import DockerPage from '@/pages/DockerPage'

function PlatformLayout() {
  return (
    <AuthGuard>
      <AppShell>
        <Outlet />
      </AppShell>
    </AuthGuard>
  )
}

function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/" element={<LandingPage />} />

      <Route
        path="/login"
        element={
        <GuestGuard>
        <LoginPage />
        </GuestGuard>
        }
      />

      <Route
        path="/register"
        element={
        <GuestGuard>
        <RegisterPage />
        </GuestGuard>
        }
      />

      <Route
        path="/forgot-password"
        element={
        <GuestGuard>
        <ForgotPasswordPage />
        </GuestGuard>
        }
      />

      <Route
        path="/reset-password"
        element={
        <GuestGuard>
        <ResetPasswordPage />
        </GuestGuard>
        }
      />

      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/* Protected platform routes */}
      <Route element={<PlatformLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/deployments" element={<DeploymentsPage />} />
        <Route path="/docker" element={<DockerPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      {/* Redirect and fallback */}
      <Route path="/home" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default App