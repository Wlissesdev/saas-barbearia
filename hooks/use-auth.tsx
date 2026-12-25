'use client'

import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { useRouter } from 'next/navigation'

interface User {
  id: string
  name: string
  email: string
  businessName: string
  avatar?: string
  role: string
  tenantId: string
  isActive?: boolean
  businessPlan?: string
  subscriptionEnd?: string | null
  professionalId?: string
}

interface AuthContextType {
  user: User | null
  // Retained as null for backwards compatibility; JWTs stay in HttpOnly cookies.
  token: string | null
  login: (email: string, password: string) => Promise<{
    success: boolean
    error?: string
    suggestion?: string
    needsRegistration?: boolean
  }>
  logout: () => void
  isLoading: boolean
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    let active = true

    // Remove credentials written by older client versions. The server-side
    // HttpOnly cookie is now the only persistent authentication credential.
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_user')
    localStorage.removeItem('token')
    localStorage.removeItem('user')

    const restoreSession = async () => {
      try {
        const response = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) {
          if (active) setUser(null)
          return
        }
        const data = await response.json()
        if (!data?.user?.id || !data?.user?.tenantId) {
          if (active) setUser(null)
          return
        }
        if (active) {
          setUser(data.user)
          if (window.location.pathname === '/login') router.replace('/dashboard')
        }
      } catch {
        if (active) setUser(null)
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void restoreSession()
    return () => { active = false }
  }, [router])

  const login = async (email: string, password: string) => {
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json().catch(() => ({}))

      if (response.ok && data?.user?.id && data?.user?.tenantId) {
        setUser(data.user)
        router.push('/dashboard')
        return { success: true }
      }

      if (data.needsRegistration === true ||
          data.message?.includes('não encontrado') ||
          data.message?.includes('não possui cadastro') ||
          data.message?.includes('E-mail não encontrado')) {
        return {
          success: false,
          error: data.message || 'E-mail não encontrado',
          suggestion: data.suggestion || 'Clique em "Cadastre-se" para criar sua conta.',
          needsRegistration: true,
        }
      }

      return { success: false, error: data.message || 'Credenciais inválidas' }
    } catch {
      return { success: false, error: 'Erro de conexão' }
    }
  }

  const logout = () => {
    setUser(null)
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_user')
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => undefined)
    router.push('/login')
  }

  const value: AuthContextType = {
    user,
    token: null,
    login,
    logout,
    isLoading,
    isAuthenticated: !!user,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider')
  }
  return context
}
