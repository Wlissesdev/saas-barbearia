"use client"

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from './use-auth'

export interface SubscriptionInfo {
  isActive: boolean
  plan: string
  isExpired: boolean
  daysUntilExpiry?: number
  canAccessFeature: (feature: string) => boolean
  planCycle?: 'MONTHLY' | 'ANNUAL'
  originalPlanName?: string
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'INACTIVE' | 'CANCELED'
}

export interface PlanLimits {
  clients: { current: number; limit: number; allowed: boolean }
  appointments: { current: number; limit: number; allowed: boolean }
  services: { current: number; limit: number; allowed: boolean }
  professionals: { current: number; limit: number; allowed: boolean }
}

export function useSubscription() {
  const { user } = useAuth()
  const [subscriptionInfo, setSubscriptionInfo] = useState<SubscriptionInfo | null>(null)
  const [planLimits, setPlanLimits] = useState<PlanLimits | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Buscar informações da assinatura
  const fetchSubscriptionInfo = useCallback(async () => {
    if (!user?.id) return

    try {
      setLoading(true)
      
      // Obter token do localStorage
      if (!token) {
        throw new Error('Token de autenticação não encontrado')
      }

      const response = await fetch('/api/subscription/info', {
        headers: {
          'Content-Type': 'application/json'
        }
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.message || `HTTP ${response.status}: Failed to fetch subscription info`)
      }
      
      const data = await response.json()
      setSubscriptionInfo(data)
      setError(null)
    } catch (err) {
      console.error('Erro ao buscar informações da assinatura:', err)
      setError(err instanceof Error ? err.message : 'Erro desconhecido')
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  // Buscar limites do plano
  const fetchPlanLimits = useCallback(async () => {
    if (!user?.id) return

    try {
      // Obter token do localStorage
      if (!token) {
        throw new Error('Token de autenticação não encontrado')
      }

      const response = await fetch('/api/subscription/limits', {
        headers: {
          'Content-Type': 'application/json'
        }
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.message || `HTTP ${response.status}: Failed to fetch plan limits`)
      }
      
      const data = await response.json()
      setPlanLimits(data)
    } catch (err) {
      console.error('Erro ao buscar limites do plano:', err)
    }
  }, [user?.id])

  // Verificar se pode acessar uma funcionalidade
  const canAccessFeature = (feature: string): boolean => {
    if (!subscriptionInfo) return false
    return subscriptionInfo.canAccessFeature(feature)
  }

  // Verificar se pode criar mais recursos
  const canCreateMore = (resource: keyof PlanLimits): boolean => {
    if (!planLimits) return false
    return planLimits[resource].allowed
  }

  // Obter informações de uso de um recurso
  const getResourceUsage = (resource: keyof PlanLimits) => {
    if (!planLimits) return null
    return planLimits[resource]
  }

  // Verificar se está próximo do limite
  const isNearLimit = (resource: keyof PlanLimits, threshold = 0.8): boolean => {
    if (!planLimits) return false
    const usage = planLimits[resource]
    if (usage.limit === -1) return false // Ilimitado
    return usage.current / usage.limit >= threshold
  }

  // Obter informações do plano atual
  const getPlanInfo = () => {
    if (!subscriptionInfo) return null
    
    return {
      name: subscriptionInfo.plan,
      isActive: subscriptionInfo.isActive,
      isExpired: subscriptionInfo.isExpired,
      daysUntilExpiry: subscriptionInfo.daysUntilExpiry,
  planCycle: subscriptionInfo.planCycle,
      // Upgrade recomendado se plano BASIC (para upsell) ou assinatura perto de expirar
      needsUpgrade: subscriptionInfo.plan === 'BASIC' || (!!subscriptionInfo.daysUntilExpiry && subscriptionInfo.daysUntilExpiry <= 7)
    }
  }

  // Gerenciar assinatura (abrir portal da Kirvano)
  const manageSubscription = async (): Promise<string> => {
    if (!user?.id) {
      throw new Error('Usuário não autenticado')
    }

    try {
      // Obter token do localStorage
      if (!token) {
        throw new Error('Token de autenticação não encontrado')
      }

      const response = await fetch('/api/subscriptions/manage-portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      })
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.details || errorData.error || `Erro ${response.status}: Não foi possível gerar o link do portal`)
      }
      
      const data = await response.json()
      
      if (!data.portalUrl) {
        throw new Error('URL do portal não foi retornada')
      }
      
      return data.portalUrl
    } catch (err) {
      console.error('Erro ao gerar link do portal:', err)
      throw err instanceof Error ? err : new Error('Erro desconhecido ao gerar link do portal')
    }
  }

  // Atualizar dados
  const refresh = useCallback(async () => {
    await Promise.all([
      fetchSubscriptionInfo(),
      fetchPlanLimits()
    ])
  }, [fetchSubscriptionInfo, fetchPlanLimits])

  useEffect(() => {
    if (user?.id) {
      // chamada inicial
      refresh()
    }
  }, [user?.id, refresh])

  return {
    subscriptionInfo,
    planLimits,
    loading,
    error,
    canAccessFeature,
    canCreateMore,
    getResourceUsage,
    isNearLimit,
    getPlanInfo,
    manageSubscription,
    refresh
  }
}
