"use client"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Calendar,
  Clock,
  Plus,
  ChevronLeft,
  ChevronRight,
  Users,
  CheckCircle,
  AlertCircle,
  XCircle,
  Check,
  X,
  Edit3,
  Trash2,
  RefreshCw,
  Search,
  ChevronDown,
} from "lucide-react"
import { DollarSign, Smartphone, CreditCard, Star } from "lucide-react"
import { useProfessionals } from "@/hooks/use-api"
import { useAuth } from "@/hooks/use-auth"
import { useAppointments, useClients, useServices, useEstablishment } from "@/hooks/use-api"
import { useWorkingHours } from "@/hooks/use-working-hours"
import { useToast } from "@/hooks/use-toast"
import { formatBrazilTime, getBrazilDayOfWeek, getBrazilDayNameEn, debugTimezone, parseDateTime, toLocalISOString, toLocalDateString, parseDatabaseDateTime, extractTimeFromDateTime } from "@/lib/timezone"
import { formatCurrency } from "@/lib/currency"
import { PaymentMethodModal } from "@/components/ui/payment-method-modal"
import { useAgendaAvailability } from "@/hooks/use-agenda-availability"
import { useProfessionalAvailability } from "@/hooks/use-schedule"
import { Switch } from "@/components/ui/switch"

export default function AgendaPage() {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [selectedProfessional, setSelectedProfessional] = useState("todos")
  const [selectedStatus, setSelectedStatus] = useState("todos")
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false)
  const [isEditAppointmentOpen, setIsEditAppointmentOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [isValidating, setIsValidating] = useState(false)
  const [isCompletingAppointment, setIsCompletingAppointment] = useState(false)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [appointmentToComplete, setAppointmentToComplete] = useState<any>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean
    type: 'complete' | 'cancel' | 'delete' | null
    appointmentId: string
    clientName: string
    serviceName: string
  }>({
    isOpen: false,
    type: null,
    appointmentId: '',
    clientName: '',
    serviceName: ''
  })
  const [newAppointment, setNewAppointment] = useState({
    endUserId: "",
    professionalId: "",
    serviceId: "",
    date: "",
    time: "",
    notes: ""
  })
  // 🆕 Upsell: suporte a múltiplos serviços
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  const [totalDuration, setTotalDuration] = useState<number>(0)
  const [totalPrice, setTotalPrice] = useState<number>(0)
  // Créditos de pacotes: verificação e uso opcional
  const [availableCredits, setAvailableCredits] = useState<number>(0)
  const [creditExpiresAt, setCreditExpiresAt] = useState<Date | null>(null)
  const [creditExpiryIsCycle, setCreditExpiryIsCycle] = useState<boolean>(false)
  const [creditInfoLoading, setCreditInfoLoading] = useState<boolean>(false)
  const [usePackageCredit, setUsePackageCredit] = useState<boolean>(false)
  // Assinatura/cobertura
  const [isCoveredBySubscription, setIsCoveredBySubscription] = useState<boolean>(false)
  const [coverageMessage, setCoverageMessage] = useState<string>("")
  const [showServicePicker, setShowServicePicker] = useState<boolean>(false)
  const [editingAppointment, setEditingAppointment] = useState<any>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  
  // 🚀 NOVO: Estado para slots disponíveis (para evitar chamadas assíncronas na UI)
  const [availableTimeSlots, setAvailableTimeSlots] = useState<string[]>([])
  const [loadingTimeSlots, setLoadingTimeSlots] = useState(false)
  
  // Estados para pesquisa de clientes
  const [clientSearchTerm, setClientSearchTerm] = useState("")
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false)
  const [groupedClientResults, setGroupedClientResults] = useState<{ registeredClients: any[]; walkInClients: any[] }>({ registeredClients: [], walkInClients: [] })
  const [clientSearchLoading, setClientSearchLoading] = useState(false)
  const [quickCreatingClient, setQuickCreatingClient] = useState(false)
  
  // Hooks para dados reais do banco de dados
  const { appointments, loading: appointmentsLoading, error: appointmentsError, fetchAppointments, createAppointment, updateAppointment, deleteAppointment } = useAppointments()
  const { clients, loading: clientsLoading, error: clientsError, fetchClients } = useClients()
  const { services, loading: servicesLoading, error: servicesError, fetchServices } = useServices()
  const { professionals: professionalsData, loading: professionalsLoading, fetchProfessionals } = useProfessionals()
  const { user } = useAuth()
  const isCollaborator = user?.role === 'COLLABORATOR'
  const authProfessionalId = (user as any)?.professionalId
  const { establishment, loading: establishmentLoading, fetchEstablishment } = useEstablishment()
  const {
    workingHours,
    loading: workingHoursLoading,
    error: workingHoursError,
    fetchWorkingHours,
    getWorkingHoursForDay,
    isEstablishmentOpen,
    isTimeWithinWorkingHours
  } = useWorkingHours()
  
  // Cobertura por agendamento (assinatura/pacote) para exibir badges SEM depender de tokens em notes
  type Cov = { covered: boolean; coveredBy?: 'subscription' | 'package'; ts: number }
  const COVERAGE_TTL_MS = 20000
  const coverageCacheRef = useRef<Map<string, Cov>>(new Map())
  const [coverageById, setCoverageById] = useState<Record<string, { coveredBy?: 'subscription' | 'package'; covered: boolean }>>({})

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      // ✅ CORREÇÃO: Incluir todos os agendamentos, mas com lógica inteligente de skip
      const candidates = (filteredAppointments || []).filter(apt => apt && apt.id && apt.status !== 'CANCELLED')
      const now = Date.now()
      const updates: Record<string, { coveredBy?: 'subscription' | 'package'; covered: boolean }> = {}
      
      for (const apt of candidates) {
        const id = apt.id as string
        
        // Skip se agendamento está concluído E já tem paymentSource definido
        // (nesse caso, o badge definitivo de paymentSource será usado)
        if (apt.status === 'COMPLETED' && (apt as any).paymentSource) {
          continue
        }
        
        // Usar cache se ainda válido
        const cached = coverageCacheRef.current.get(id)
        if (cached && now - cached.ts < COVERAGE_TTL_MS) {
          updates[id] = { covered: cached.covered, coveredBy: cached.coveredBy }
          continue
        }
        
        // Não refetch para agendamentos concluídos há mais de 5 min (já estável)
        if (apt.status === 'COMPLETED' && apt.completedAt) {
          const completedTime = new Date(apt.completedAt).getTime()
          if (now - completedTime > 300000) { // 5 min
            // Manter valor cached existente ou definir como não coberto
            const existing = coverageCacheRef.current.get(id)
            if (existing) {
              updates[id] = { covered: existing.covered, coveredBy: existing.coveredBy }
            }
            continue
          }
        }
        
        try {
          const resp = await fetch('/api/coverage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appointmentId: id }) })
          if (!resp.ok) {
            coverageCacheRef.current.set(id, { covered: false, ts: Date.now() })
            updates[id] = { covered: false }
            continue
          }
          const decision = await resp.json()
          const covered = !!decision?.covered
          const coveredBy: 'subscription' | 'package' | undefined = covered ? decision.coveredBy : undefined
          coverageCacheRef.current.set(id, { covered, coveredBy, ts: Date.now() })
          updates[id] = { covered, coveredBy }
        } catch {
          coverageCacheRef.current.set(id, { covered: false, ts: Date.now() })
          updates[id] = { covered: false }
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setCoverageById(prev => ({ ...prev, ...updates }))
      }
    }
    run()
    return () => { cancelled = true }
  }, [appointments?.length || 0, currentDate])
  const { toast } = useToast()

  // Fechar picker de serviços ao clicar fora ou pressionar ESC
  useEffect(() => {
    if (!showServicePicker) return
    function handleClick(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (target.closest('[data-service-picker]')) return
      setShowServicePicker(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setShowServicePicker(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [showServicePicker])
  
  // 🚀 NOVO: Hook para disponibilidade com regras de profissional
  const {
    getProfessionalAvailableSlots,
    checkProfessionalSchedule,
    initializeBusinessSlug,
    isReady: agendaAvailabilityReady,
    isLoading: agendaAvailabilityLoading,
    error: agendaAvailabilityError,
    businessSlug
  } = useAgendaAvailability()

  // 🎯 NOVO: Hook para availability-v2 API
  const { getAvailableSlots: getAvailableSlotsFromAPI, isLoading: scheduleLoading } = useProfessionalAvailability()

  // Função para refresh manual de dados
  const handleRefreshData = async () => {
    setIsRefreshing(true)
    try {
      const currentDateString = toLocalDateString(currentDate)
  const professionalParam = isCollaborator ? authProfessionalId : (selectedProfessional === "todos" ? undefined : selectedProfessional)
      const statusParam = selectedStatus === "todos" ? undefined : selectedStatus
      
      await Promise.allSettled([
        fetchAppointments(currentDateString, statusParam, professionalParam),
        fetchClients(),
        fetchServices(),
        fetchProfessionals(),
        fetchEstablishment(),
        fetchWorkingHours()
      ])
      
      setLastUpdated(new Date())
      
      toast({
        title: "✅ Dados Atualizados",
        description: "Informações da agenda foram atualizadas com sucesso!",
      })
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('Erro ao atualizar dados:', error)
      }
      toast({
        title: "❌ Erro ao Atualizar",
        description: "Erro ao atualizar dados. Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setIsRefreshing(false)
    }
  }

  // Carregar dados ao montar o componente
  useEffect(() => {
    const loadData = async () => {
      try {
        await Promise.allSettled([
          fetchAppointments(),
          fetchClients(),
          fetchServices(),
          fetchProfessionals(),
          fetchEstablishment(),
          fetchWorkingHours(),
          // Inicializar business slug para regras de profissional
          initializeBusinessSlug()
        ])
      } catch (error) {
        if (process.env.NODE_ENV === 'development') {
          console.error('Erro ao carregar dados:', error)
        }
      }
    }
    
    loadData()
  }, []) // Sem dependências para executar apenas uma vez

  // Debug para verificar se os dados estão chegando (apenas uma vez)
  useEffect(() => {
    if (appointments && clients && services && professionalsData) {
      if (process.env.NODE_ENV === 'development') {
        console.log('✅ Todos os dados carregados:', {
          appointments: appointments?.length || 0,
          clients: clients?.length || 0,
          services: services?.length || 0,
          professionals: professionalsData?.length || 0,
          agendaAvailabilityReady,
          businessSlug,
          agendaAvailabilityLoading,
          agendaAvailabilityError
        })
      }
    }
  }, [appointments?.length, clients?.length, services?.length, professionalsData?.length, agendaAvailabilityReady, businessSlug])

  // 🆕 Recalcular totais (preço e duração) ao mudar seleção de serviços
  useEffect(() => {
    const selected = services.filter(s => selectedServices.includes(s.id))
    const duration = selected.reduce((sum, s) => sum + (s.duration || 0), 0)
    const price = selected.reduce((sum, s) => sum + Number(s.price || 0), 0)
    setTotalDuration(duration)
    setTotalPrice(price)
    // Sincronizar serviceId legado (primeiro serviço) para compatibilidade com validações existentes
    setNewAppointment(prev => {
      const first = selectedServices[0] || ""
      return prev.serviceId === first ? prev : { ...prev, serviceId: first }
    })
    // Sempre que serviços mudarem, resetar uso de crédito (exige revalidação)
    setUsePackageCredit(false)
  }, [selectedServices, services])

  // Limpar horário quando serviço, data ou profissional mudam (mas NÃO quando estamos editando)
  useEffect(() => {
    // 🔧 CORREÇÃO + Upsell: limpar horário quando muda conjunto de serviços, data ou profissional (não em edição)
    if (!editingAppointment && (selectedServices.length > 0 || newAppointment.date || newAppointment.professionalId)) {
      setNewAppointment(prev => {
        // Só limpar o time se ele já não estiver vazio (evita loop infinito)
        if (prev.time !== "") {
          return {...prev, time: ""}
        }
        return prev
      })
      // Limpar erro do backend quando dados importantes mudam
      setBackendError(null)
    }
  }, [selectedServices.length, newAppointment.date, newAppointment.professionalId, editingAppointment])

  // Resetar estado de créditos/assinatura apenas quando o conjunto de serviços OU o cliente mudarem
  useEffect(() => {
    setAvailableCredits(0)
    setCreditExpiresAt(null)
    setCreditExpiryIsCycle(false)
    setUsePackageCredit(false)
    setIsCoveredBySubscription(false)
    setCoverageMessage("")
  }, [selectedServices.join(','), newAppointment.endUserId])

  // Limpar erro do backend quando modal é aberto
  useEffect(() => {
    if (isNewAppointmentOpen) {
      setBackendError(null)
    }
  }, [isNewAppointmentOpen])

  // Buscar cobertura (assinatura prioritária) e créditos de pacote quando cliente e conjunto de serviços estiverem selecionados (combo exato)
  useEffect(() => {
    const fetchCredits = async () => {
      try {
        if (!newAppointment.endUserId || (selectedServices.length === 0 && !newAppointment.serviceId)) {
          setAvailableCredits(0)
          setCreditExpiresAt(null)
          setCreditExpiryIsCycle(false)
          setUsePackageCredit(false)
          setIsCoveredBySubscription(false)
          setCoverageMessage("")
          return
        }
        setCreditInfoLoading(true)
        const serviceIds = (selectedServices.length > 0 ? selectedServices : [newAppointment.serviceId]).join(',')
        const sp = new URLSearchParams({ clientId: newAppointment.endUserId, serviceIds })
        const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
        const res = await fetch(`/api/client-coverage-combo?${sp.toString()}`, {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data?.message || 'Erro ao verificar créditos')
        const wasUsing = usePackageCredit
        if (data.coveredBy === 'subscription') {
          setIsCoveredBySubscription(true)
          setCoverageMessage(data.message || 'Coberto por assinatura')
          setAvailableCredits(0)
          setCreditExpiresAt(null)
          setCreditExpiryIsCycle(false)
          setUsePackageCredit(false)
        } else if (data.coveredBy === 'package' && data.package) {
          setIsCoveredBySubscription(false)
          setCoverageMessage(data.message || '')
          setAvailableCredits(Number(data.package.creditsRemaining || 0))
          if (data.package.cycleEndAt) {
            setCreditExpiresAt(new Date(data.package.cycleEndAt))
            setCreditExpiryIsCycle(true)
          } else {
            setCreditExpiresAt(data.package.expiresAt ? new Date(data.package.expiresAt) : null)
            setCreditExpiryIsCycle(!!data.package.expiresAt)
          }
          if (wasUsing) setUsePackageCredit(true)
        } else {
          setIsCoveredBySubscription(false)
          setCoverageMessage("")
          setAvailableCredits(0)
          setCreditExpiresAt(null)
          setCreditExpiryIsCycle(false)
          setUsePackageCredit(false)
        }
      } catch (e) {
        if (process.env.NODE_ENV === 'development') {
          console.error('Erro ao buscar créditos do cliente:', e)
        }
        setAvailableCredits(0)
        setCreditExpiresAt(null)
        setUsePackageCredit(false)
        setIsCoveredBySubscription(false)
        setCoverageMessage("")
      } finally {
        setCreditInfoLoading(false)
      }
    }
    fetchCredits()
  }, [newAppointment.endUserId, selectedServices.join(','), newAppointment.serviceId])

  // ✅ Recarregar dados quando filtros mudarem (profissional, data, status)
  useEffect(() => {
    const loadFilteredData = async () => {
      try {
        // Formatar data atual para enviar para API
        const currentDateString = toLocalDateString(currentDate)
        
        // Preparar parâmetros para a API
  const professionalParam = isCollaborator ? authProfessionalId : (selectedProfessional === "todos" ? undefined : selectedProfessional)
        const statusParam = selectedStatus === "todos" ? undefined : selectedStatus
        
        // Buscar agendamentos filtrados
        await fetchAppointments(currentDateString, statusParam, professionalParam)
      } catch (error) {
        if (process.env.NODE_ENV === 'development') {
          console.error('Erro ao carregar dados filtrados:', error)
        }
      }
    }
    
    loadFilteredData()
  }, [selectedProfessional, selectedStatus, currentDate, isCollaborator, authProfessionalId]) // Inclui dependências de role

  // Fechar dropdown de clientes ao clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isClientDropdownOpen) {
        const target = event.target as Element
        if (!target.closest('[data-client-dropdown]')) {
          setIsClientDropdownOpen(false)
        }
      }
    }

    if (isClientDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isClientDropdownOpen])

  // Prevenir scroll do body quando modal está aberto
  useEffect(() => {
    if (isNewAppointmentOpen) {
      // Impedir scroll do body
      document.body.style.overflow = 'hidden'
      // Adicionar padding para compensar a barra de scroll
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      document.body.style.paddingRight = `${scrollbarWidth}px`
    } else {
      // Restaurar scroll do body
      document.body.style.overflow = 'unset'
      document.body.style.paddingRight = '0px'
    }

    // Cleanup: sempre restaurar quando componente desmonta
    return () => {
      document.body.style.overflow = 'unset'
      document.body.style.paddingRight = '0px'
    }
  }, [isNewAppointmentOpen])

  // 🚀 NOVO: useEffect para atualizar slots disponíveis automaticamente
  useEffect(() => {
    const updateAvailableSlots = async () => {
      if (selectedServices.length === 0 || !newAppointment.date) {
        setAvailableTimeSlots([])
        return
      }

      setLoadingTimeSlots(true)
      try {
        const slots = await getAvailableTimeSlots(editingAppointment?.id)
        setAvailableTimeSlots(slots)
      } catch (error) {
        if (process.env.NODE_ENV === 'development') {
          console.error('Erro ao atualizar slots:', error)
        }
        setAvailableTimeSlots([])
      } finally {
        setLoadingTimeSlots(false)
      }
    }

    updateAvailableSlots()
  }, [selectedServices.length, totalDuration, newAppointment.date, newAppointment.professionalId, editingAppointment?.id])

  // Função para gerar horários baseado nos horários de funcionamento específicos por dia
  const generateTimeSlotsForDate = (date: Date) => {
    try {
      const slots = []
      
      // Verificar se o estabelecimento está aberto no dia
      if (!isEstablishmentOpen(date)) {
        if (process.env.NODE_ENV === 'development') {
          console.log(`🚫 Estabelecimento fechado em ${date.toDateString()}`)
        }
        return []
      }
      
      // Obter horários específicos do dia
      const dayConfig = getWorkingHoursForDay(date)
      
      if (!dayConfig.isOpen || !dayConfig.startTime || !dayConfig.endTime) {
        if (process.env.NODE_ENV === 'development') {
          console.log(`🚫 Configuração inválida para ${date.toDateString()}:`, dayConfig)
        }
        return []
      }
      
      // Validar formato de horários
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/
      if (!timeRegex.test(dayConfig.startTime) || !timeRegex.test(dayConfig.endTime)) {
        if (process.env.NODE_ENV === 'development') {
          console.error(`🚫 Formato de horário inválido:`, dayConfig)
        }
        return []
      }
      
      // Converter horários para números
      const [startHour, startMinute] = dayConfig.startTime.split(':').map(Number)
      const [endHour, endMinute] = dayConfig.endTime.split(':').map(Number)
      
      const startTotalMinutes = startHour * 60 + startMinute
      const endTotalMinutes = endHour * 60 + endMinute
      
      // Validar se horário de início é menor que fim
      if (startTotalMinutes >= endTotalMinutes) {
        if (process.env.NODE_ENV === 'development') {
          console.error(`🚫 Horário de início deve ser menor que fim:`, dayConfig)
        }
        return []
      }
      
      // Intervalo dinâmico configurável (fallback 5)
      const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0
        ? Number(establishment.slotInterval)
        : 5
      
      // Gerar slots apenas dentro do horário de funcionamento
      for (let currentMinutes = startTotalMinutes; currentMinutes < endTotalMinutes; currentMinutes += interval) {
        const hour = Math.floor(currentMinutes / 60)
        const minute = currentMinutes % 60
        const time = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
        slots.push(time)
      }
      
      if (process.env.NODE_ENV === 'development') {
        console.log(`✅ Gerados ${slots.length} slots para ${date.toDateString()}:`, {
          funcionamento: `${dayConfig.startTime} - ${dayConfig.endTime}`,
          primeiros3: slots.slice(0, 3),
          ultimos3: slots.slice(-3)
        })
      }
      
      return slots
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro ao gerar slots de horário:', error)
      }
      return []
    }
  }

  // Função para gerar horários (baseado nos horários de funcionamento do estabelecimento) - mantida para compatibilidade
  const generateTimeSlots = () => {
    return generateTimeSlotsForDate(currentDate)
  }

  // Função para filtrar clientes baseada na pesquisa
  // Busca inteligente (agrupada) - dispara somente quando termo muda (debounce 300ms)
  useEffect(() => {
    if (!isClientDropdownOpen) return
    const term = clientSearchTerm.trim()
    if (!term) { setGroupedClientResults({ registeredClients: [], walkInClients: [] }); return }
    const controller = new AbortController()
    const t = setTimeout(async () => {
      try {
        setClientSearchLoading(true)
        const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
        const res = await fetch(`/api/clients?grouped=true&search=${encodeURIComponent(term)}`, {
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          signal: controller.signal
        })
        if (res.ok) {
          const data = await res.json()
          setGroupedClientResults({
            registeredClients: Array.isArray(data.registeredClients) ? data.registeredClients : [],
            walkInClients: Array.isArray(data.walkInClients) ? data.walkInClients : []
          })
        }
      } catch (e) {
        if ((e as any).name !== 'AbortError') console.error('Erro busca clientes agrupados', e)
      } finally {
        setClientSearchLoading(false)
      }
    }, 300)
    return () => { clearTimeout(t); controller.abort() }
  }, [clientSearchTerm, isClientDropdownOpen])

  const handleQuickCreateWalkIn = async () => {
    if (!clientSearchTerm.trim()) return
    try {
      setQuickCreatingClient(true)
      const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
      const res = await fetch('/api/clients/quick-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ name: clientSearchTerm, phone: '' })
      })
      if (res.ok) {
        const data = await res.json()
        const created = data.client
        setNewAppointment(prev => ({ ...prev, endUserId: created.id }))
        setClientSearchTerm(created.name)
        setIsClientDropdownOpen(false)
        toast({ title: 'Cliente criado', description: 'Cliente de balcão criado e selecionado.' })
      } else {
        toast({ title: 'Falha ao criar cliente', description: 'Tente novamente.', variant: 'destructive' })
      }
    } catch (e) {
      toast({ title: 'Erro', description: 'Não foi possível criar cliente.', variant: 'destructive' })
    } finally {
      setQuickCreatingClient(false)
    }
  }

  // 🇧🇷 OTIMIZADO: Obter agendamentos do dia atual (sem conversões UTC) usando useMemo
  const todayAppointments = useMemo(() => {
    return appointments.filter(apt => {
      // Parse seguro do dateTime do banco (sem conversão UTC automática)
      const aptDate = parseDatabaseDateTime(apt.dateTime || apt.date)
      const aptDateString = toLocalDateString(aptDate) // YYYY-MM-DD
      const currentDateString = toLocalDateString(currentDate) // YYYY-MM-DD
      
      return aptDateString === currentDateString
    })
  }, [appointments, currentDate]) // Dependências: só recalcula quando appointments ou currentDate mudam

  // 🇧🇷 OTIMIZADO: Função para verificar se um horário está ocupado usando useCallback
  const isTimeSlotOccupied = useCallback((time: string, professionalId?: string, excludeAppointmentId?: string) => {
    return todayAppointments.some(apt => {
      // 🚫 CORREÇÃO CRÍTICA: Excluir agendamentos cancelados da verificação de ocupação
      if (apt.status === 'CANCELLED' || apt.status === 'cancelled') {
        return false // Agendamentos cancelados não ocupam horários
      }
      
      // 🔧 CORREÇÃO: Excluir o agendamento sendo editado da verificação de conflito
      if (excludeAppointmentId && apt.id === excludeAppointmentId) {
        return false // Não considerar o próprio agendamento como conflito
      }
      
      // Parse seguro do dateTime do banco (sem conversão UTC automática)
      const aptDateTime = parseDatabaseDateTime(apt.dateTime || `${apt.date} ${apt.time}`)
      const aptStartTimeString = extractTimeFromDateTime(apt.dateTime) // HH:mm sem UTC
      
      // 🇧🇷 CORREÇÃO: Usar apt.duration diretamente (já salvo no agendamento) 
      // ou calcular da soma dos serviços se não existir
      let appointmentDuration = apt.duration
      if (!appointmentDuration && apt.services?.length > 0) {
        appointmentDuration = apt.services.reduce((total: number, service: any) => total + (service.duration || 0), 0)
      }
      const serviceDuration = appointmentDuration || 30 // fallback para 30 min
      
      // Calcular horário de fim do agendamento (em timezone brasileiro)
      const aptEndTimeBrazil = new Date(aptDateTime.getTime() + (serviceDuration * 60000))
      const aptEndTimeString = `${String(aptEndTimeBrazil.getHours()).padStart(2, '0')}:${String(aptEndTimeBrazil.getMinutes()).padStart(2, '0')}`
      
      // Converter horários para minutos para facilitar comparação
      const timeToMinutes = (timeStr: string) => {
        const [hours, minutes] = timeStr.split(':').map(Number)
        return hours * 60 + minutes
      }
      
      const slotMinutes = timeToMinutes(time)
      const aptStartMinutes = timeToMinutes(aptStartTimeString)
      const aptEndMinutes = timeToMinutes(aptEndTimeString)
      
      // Verificar se o slot está dentro do período do agendamento
      const isWithinAppointment = slotMinutes >= aptStartMinutes && slotMinutes < aptEndMinutes
      
      // Verificar filtro de profissional
      const matchesProfessional = !professionalId || apt.professionalId === professionalId
      
      return isWithinAppointment && matchesProfessional
    })
  }, [todayAppointments]) // Dependência: só recalcula quando todayAppointments muda

  // Função robusta para verificar conflitos de agendamento
  const hasConflict = (appointmentData: {
    date: string
    time: string
    serviceId: string
    professionalId?: string
  }) => {
    try {
      const { date, time, serviceId, professionalId } = appointmentData
      
      // Validar dados de entrada
      if (!date || !time || !serviceId) return true
      
      // Obter serviço selecionado
      const selectedService = services.find(s => s.id === serviceId)
      if (!selectedService) return true
      
      const serviceDuration = selectedService.duration || 30
      
      // Converter para formato consistente (ISO)
      const [year, month, day] = date.split('-').map(Number)
      const [hours, minutes] = time.split(':').map(Number)
      
      const newStartTime = new Date(year, month - 1, day, hours, minutes, 0)
      const newEndTime = new Date(newStartTime.getTime() + (serviceDuration * 60000))
      
      // Filtrar agendamentos da mesma data que não estão cancelados
      const dayAppointments = appointments.filter(apt => {
        if (!apt.dateTime) return false
        if (apt.status === 'CANCELLED' || apt.status === 'cancelled') return false
        
        // Ignorar o próprio agendamento em caso de edição
        if (editingAppointment && apt.id === editingAppointment.id) return false
        
        const aptDate = parseDatabaseDateTime(apt.dateTime)
        return aptDate.toDateString() === newStartTime.toDateString()
      })
      
      // Verificar conflitos
      return dayAppointments.some(existingApt => {
        const existingStartTime = parseDatabaseDateTime(existingApt.dateTime)
        const existingServiceDuration = existingApt.duration || 30
        const existingEndTime = new Date(existingStartTime.getTime() + (existingServiceDuration * 60000))
        
        // Verificar sobreposição de horários
        const hasTimeOverlap = (newStartTime < existingEndTime) && (newEndTime > existingStartTime)
        
        // Se não há profissional especificado, verificar apenas sobreposição geral
        if (!professionalId) {
          return hasTimeOverlap
        }
        
        // Se há profissional especificado, verificar conflito apenas com o mesmo profissional
        if (existingApt.professionalId && professionalId === existingApt.professionalId) {
          return hasTimeOverlap
        }
        
        return false
      })
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('Erro ao verificar conflitos:', error)
      }
      return true // Em caso de erro, considerar como conflito para segurança
    }
  }

  // Função para verificar se é possível agendar um serviço em determinado horário
  const canScheduleService = (time: string, serviceDuration: number, professionalId?: string, excludeAppointmentId?: string) => {
    const timeToMinutes = (timeStr: string) => {
      const [hours, minutes] = timeStr.split(':').map(Number)
      return hours * 60 + minutes
    }

    const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0
      ? Number(establishment.slotInterval)
      : 5

    const startMinutes = timeToMinutes(time)
    const endMinutes = startMinutes + serviceDuration
    const slots = generateTimeSlots()

    // Se estamos editando um agendamento, permitir que o novo horário caia totalmente dentro
    // da janela original (mesmo que os slots internos estejam "ocupados" pelo próprio agendamento)
    let originalWindow: { start: number; end: number } | null = null
    if (editingAppointment && excludeAppointmentId && editingAppointment.id === excludeAppointmentId && editingAppointment.dateTime) {
      try {
        const originalStart = parseDatabaseDateTime(editingAppointment.dateTime)
        const originalDuration = editingAppointment.duration || serviceDuration
        const originalEnd = new Date(originalStart.getTime() + originalDuration * 60000)
        originalWindow = {
          start: originalStart.getHours() * 60 + originalStart.getMinutes(),
          end: originalEnd.getHours() * 60 + originalEnd.getMinutes()
        }
      } catch {}
    }

    for (let currentMinutes = startMinutes; currentMinutes < endMinutes; currentMinutes += interval) {
      const hours = Math.floor(currentMinutes / 60)
      const minutes = currentMinutes % 60
      const slotTime = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`

      // Se slot pertence ao intervalo original do agendamento sendo editado, ignorar conflito
      if (originalWindow && currentMinutes >= originalWindow.start && currentMinutes < originalWindow.end) {
        continue
      }

      if (slots.includes(slotTime) && isTimeSlotOccupied(slotTime, professionalId, excludeAppointmentId)) {
        return false
      }
    }

    return true
  }

  // 🇧🇷 OTIMIZADO: Calcular estatísticas do dia usando useMemo
  const dayStats = useMemo(() => {
    // 🔍 Filtrar agendamentos do dia atual por profissional selecionado
    let filteredTodayAppointments = todayAppointments
    
    // Se um profissional específico está selecionado, filtrar por ele
    if (!isCollaborator && selectedProfessional !== "todos") {
      filteredTodayAppointments = todayAppointments.filter(apt => apt.professionalId === selectedProfessional)
    } else if (isCollaborator && authProfessionalId) {
      filteredTodayAppointments = todayAppointments.filter(apt => apt.professionalId === authProfessionalId)
    }
    
    // ⚠️ Excluir agendamentos cancelados dos cálculos conforme solicitado
    const activeAppointments = filteredTodayAppointments.filter(apt => 
      apt.status !== 'CANCELLED' && apt.status !== 'cancelled'
    )
    
    const completed = activeAppointments.filter(apt => 
      apt.status === 'completed' || apt.status === 'COMPLETED'
    )
    const pending = activeAppointments.filter(apt => 
      apt.status === 'pending' || apt.status === 'CONFIRMED' || apt.status === 'IN_PROGRESS'
    )
    
    // 💰 Receita de agendamentos concluídos
    const totalRevenue = completed.reduce((sum, apt) => sum + (Number(apt.totalPrice) || 0), 0)
    // 💸 Comissão do colaborador nos concluídos (snapshot ou fallback pct * total)
    const totalCommission = completed.reduce((sum, apt) => {
      const snap = (apt as any)?.commissionEarned
      if (snap !== undefined && snap !== null && !isNaN(parseFloat(String(snap)))) {
        return sum + parseFloat(String(snap))
      }
      let pct: number | null = null
      const pctRaw = (apt as any)?.professional?.commissionPercentage
      if (pctRaw !== undefined && pctRaw !== null && !isNaN(parseFloat(String(pctRaw)))) {
        pct = parseFloat(String(pctRaw))
      } else if (apt.professionalId && Array.isArray(professionalsData)) {
        const prof = professionalsData.find(p => p.id === apt.professionalId)
        const profPct = (prof as any)?.commissionPercentage
        if (profPct !== undefined && profPct !== null && !isNaN(parseFloat(String(profPct)))) {
          pct = parseFloat(String(profPct))
        }
      }
      if (pct !== null) {
        const price = Number(apt.totalPrice) || 0
        return sum + parseFloat((price * pct).toFixed(2))
      }
      return sum
    }, 0)
    
    // 📊 Calcular taxa de ocupação baseada em minutos ocupados vs disponíveis
    const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0
      ? Number(establishment.slotInterval)
      : 5
    const totalSlotsInDay = generateTimeSlots().length
    const totalOccupiedSlots = activeAppointments.reduce((sum, apt) => {
      const serviceDuration = apt.duration || 30
      const slotsNeeded = Math.ceil(serviceDuration / interval) // slots conforme intervalo dinâmico
      return sum + slotsNeeded
    }, 0)
    
    const occupancyRate = totalSlotsInDay > 0 ? Math.round((totalOccupiedSlots / totalSlotsInDay) * 100) : 0

    return {
      appointmentsToday: activeAppointments.length,
      completed: completed.length,
      pending: pending.length,
      occupancyRate: Math.min(occupancyRate, 100),
      revenueToday: isCollaborator ? totalCommission : totalRevenue
    }
  }, [todayAppointments, selectedProfessional, generateTimeSlots, isCollaborator]) // Dependências para recalcular estatísticas



  // Resetar formulário
  const resetForm = () => {
    setNewAppointment({
      endUserId: "",
      professionalId: "",
      serviceId: "",
      date: "",
      time: "",
      notes: ""
    })
  setSelectedServices([])
  setTotalDuration(0)
  setTotalPrice(0)
    setEditingAppointment(null)
    setBackendError(null)
    setClientSearchTerm("")
    setIsClientDropdownOpen(false)
  }

  // Validação de dados com verificação de conflitos em tempo real
  const validateForm = async () => {
    setIsValidating(true)
    try {
      if (process.env.NODE_ENV === 'development') {
        console.log('🔍 Iniciando validação do formulário:', newAppointment)
        
        // ✅ DEBUG: Verificar se os valores realmente existem
        console.log('🔍 Validação detalhada:', {
          endUserId: { value: newAppointment.endUserId, type: typeof newAppointment.endUserId, empty: !newAppointment.endUserId },
          serviceId: { value: newAppointment.serviceId, type: typeof newAppointment.serviceId, empty: !newAppointment.serviceId },
          date: { value: newAppointment.date, type: typeof newAppointment.date, empty: !newAppointment.date },
          time: { value: newAppointment.time, type: typeof newAppointment.time, empty: !newAppointment.time },
          professionalId: { value: newAppointment.professionalId, type: typeof newAppointment.professionalId },
          notes: { value: newAppointment.notes, type: typeof newAppointment.notes }
        })
      }
      
      if (!newAppointment.endUserId) {
        if (process.env.NODE_ENV === 'development') {
          console.log('❌ Cliente não selecionado')
        }
        toast({
          title: "❌ Cliente Obrigatório",
          description: "Selecione um cliente para continuar",
          variant: "destructive",
        })
        return false
      }
      
  if (selectedServices.length === 0) {
        if (process.env.NODE_ENV === 'development') {
          console.log('❌ Serviço não selecionado')
        }
        toast({
          title: "❌ Serviço Obrigatório", 
          description: "Selecione um serviço para continuar",
          variant: "destructive",
        })
        return false
      }

      if (!newAppointment.date) {
        if (process.env.NODE_ENV === 'development') {
          console.log('❌ Data não selecionada')
        }
        toast({
          title: "❌ Data Obrigatória",
          description: "Selecione uma data para o agendamento",
          variant: "destructive",
        })
        return false
      }

      if (!newAppointment.time) {
        if (process.env.NODE_ENV === 'development') {
          console.log('❌ Horário não selecionado')
        }
        toast({
          title: "❌ Horário Obrigatório",
          description: "Selecione um horário para o agendamento",
          variant: "destructive",
        })
        return false
      }

      // Criar date usando valores locais para evitar problemas de fuso horário
      const [year, month, day] = newAppointment.date.split('-').map(Number)
      const selectedDate = new Date(year, month - 1, day)
      
      if (process.env.NODE_ENV === 'development') {
        console.log('🔍 validateForm Debug:', {
          inputDate: newAppointment.date,
          selectedDate: selectedDate.toString(),
          dayOfWeek: selectedDate.getDay()
        })
      }
      
      // ✅ PERMITIR agendamentos retroativos no dashboard - validação de data passada removida
      // Comentado para permitir retroagendamento conforme solicitado
      // const today = new Date()
      // today.setHours(0, 0, 0, 0)
      // selectedDate.setHours(0, 0, 0, 0)
      // 
      // if (selectedDate < today) {
      //   toast({
      //     title: "🚫 Data Inválida",
      //     description: "Não é possível agendar em datas passadas",
      //     variant: "destructive",
      //   })
      //   return false
      // }

      // Validar se estabelecimento está aberto no dia selecionado
      if (!isEstablishmentOpen(selectedDate)) {
        const dayName = selectedDate.toLocaleDateString('pt-BR', { weekday: 'long' })
        toast({
          title: "🏪 Estabelecimento Fechado",
          description: `O estabelecimento não funciona ${dayName}. Escolha outro dia.`,
          variant: "destructive",
        })
        return false
      }

      // Validar se horário está dentro do funcionamento
      if (!isTimeWithinWorkingHours(selectedDate, newAppointment.time)) {
        const dayConfig = getWorkingHoursForDay(selectedDate)
        toast({
          title: "⏰ Fora do Horário de Funcionamento",
          description: `Horário de funcionamento: ${dayConfig.startTime} às ${dayConfig.endTime}`,
          variant: "destructive",
        })
        setNewAppointment(prev => ({...prev, time: ""}))
        return false
      }

      // ✅ PERMITIR agendamentos retroativos no dashboard - comentado para permitir retroagendamento
      // Validar se é hoje e o horário já passou
      // const now = new Date()
      // const isToday = selectedDate.getTime() === today.getTime()
      
      // if (isToday) {
      //   const [hours, minutes] = newAppointment.time.split(':').map(Number)
      //   const appointmentTime = new Date()
      //   appointmentTime.setHours(hours, minutes, 0, 0)
      //   
      //   if (appointmentTime <= now) {
      //     toast({
      //       title: "⏰ Horário Já Passou",
      //       description: "Selecione um horário futuro para hoje",
      //       variant: "destructive",
      //     })
      //     setNewAppointment(prev => ({...prev, time: ""}))
      //     return false
      //   }
      // }

      // Verificar conflitos com dados atuais (sem recarregar)
      const appointmentData = {
        date: newAppointment.date,
        time: newAppointment.time,
  serviceId: newAppointment.serviceId, // legacy field (primeiro serviço)
        professionalId: newAppointment.professionalId || undefined
      }
      
      if (hasConflict(appointmentData)) {
        toast({
          title: "⚠️ Conflito de Horário",
          description: "Este horário já está ocupado. Escolha outro horário.",
          variant: "destructive",
        })
        setNewAppointment(prev => ({...prev, time: ""}))
        return false
      }

      // Verificar se o horário ainda está disponível (dupla verificação)
      const selectedService = services.find(s => s.id === newAppointment.serviceId)
      if (selectedService) {
        const availableSlots = await getAvailableTimeSlots()
        if (!availableSlots.includes(newAppointment.time)) {
          toast({
            title: "🚫 Horário Indisponível",
            description: "Este horário não está mais disponível. Selecione outro horário.",
            variant: "destructive",
          })
          setNewAppointment(prev => ({...prev, time: ""}))
          return false
        }
      }

      if (process.env.NODE_ENV === 'development') {
        console.log('✅ Validação concluída com sucesso')
      }
      
      // ✅ Aviso informativo para agendamentos retroativos (não bloqueante)
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      selectedDate.setHours(0, 0, 0, 0)
      
      if (selectedDate < today) {
        if (process.env.NODE_ENV === 'development') {
          console.log('⏰ Agendamento retroativo detectado - prosseguindo com aviso')
        }
      } else if (selectedDate.getTime() === today.getTime()) {
        // Se é hoje, verificar se o horário já passou
        const [hours, minutes] = newAppointment.time.split(':').map(Number)
        const appointmentTime = new Date()
        appointmentTime.setHours(hours, minutes, 0, 0)
        const now = new Date()
        
        if (appointmentTime <= now) {
          if (process.env.NODE_ENV === 'development') {
            console.log('⏰ Agendamento em horário passado (hoje) detectado - prosseguindo com aviso')
          }
        }
      }
      
      return true
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro na validação:', error)
      }
      toast({
        title: "❌ Erro de Validação",
        description: "Erro interno ao validar agendamento. Tente novamente.",
        variant: "destructive",
      })
      return false
    } finally {
      setIsValidating(false)
    }
  }

  // Criar agendamento com validação robusta
  const handleCreateAppointment = async () => {
    // Limpar erro anterior
    setBackendError(null)
    
    // 🔍 DEBUG: Log do estado atual do formulário antes da validação
    if (process.env.NODE_ENV === 'development') {
      console.log('🔍 Estado do formulário ANTES da validação:', {
        endUserId: newAppointment.endUserId,
        serviceId: newAppointment.serviceId, 
        professionalId: newAppointment.professionalId,
        date: newAppointment.date,
        time: newAppointment.time,
        notes: newAppointment.notes,
        isComplete: !!(newAppointment.endUserId && newAppointment.serviceId && newAppointment.date && newAppointment.time)
      })
    }
    
    if (!(await validateForm())) return

    setIsCreating(true)
    try {
      // Validação final antes de criar
      const appointmentData = {
        date: newAppointment.date,
        time: newAppointment.time,
        serviceId: newAppointment.serviceId,
        professionalId: newAppointment.professionalId || undefined
      }
      
      if (hasConflict(appointmentData)) {
        toast({
          title: "⚠️ Conflito Detectado",
          description: "Este horário foi ocupado por outro agendamento. Escolha outro horário.",
          variant: "destructive",
        })
        setNewAppointment(prev => ({...prev, time: ""}))
        return
      }

      // 🇧🇷 CORREÇÃO: Criar dateTime usando timezone brasileiro (agora direto)
      const appointmentDateTime = parseDateTime(newAppointment.date, newAppointment.time)
      debugTimezone(appointmentDateTime, 'Frontend - Criando agendamento')

      if (process.env.NODE_ENV === 'development') {
        console.log('🚨 CORREÇÃO UTC - Debug da data:', {
          inputDate: newAppointment.date,
          inputTime: newAppointment.time,
          localDateTime: appointmentDateTime.toString(),
          localISOString: toLocalISOString(appointmentDateTime) // ✅ Local
        })
      }

      const finalAppointmentData = {
        endUserId: newAppointment.endUserId,
        services: selectedServices.length > 0 ? selectedServices : [newAppointment.serviceId],
        professionalId: newAppointment.professionalId || undefined,
        dateTime: toLocalISOString(appointmentDateTime),
        notes: newAppointment.notes || undefined,
        // Flag opcional para uso de crédito
        usePackageCredit: usePackageCredit && availableCredits > 0 ? true : false
      }

      if (process.env.NODE_ENV === 'development') {
        console.log('🚀 Criando agendamento:', finalAppointmentData)
        console.log('🔍 Debug do formulário:', {
          endUserId: newAppointment.endUserId,
          serviceId: newAppointment.serviceId,
          professionalId: newAppointment.professionalId,
          date: newAppointment.date,
          time: newAppointment.time,
          notes: newAppointment.notes
        })
      }
      
      // ✅ Validação final antes de enviar
      if (!finalAppointmentData.endUserId || !finalAppointmentData.services || finalAppointmentData.services.length === 0 || !finalAppointmentData.dateTime) {
        if (process.env.NODE_ENV === 'development') {
          console.error('❌ Dados inválidos para envio:', finalAppointmentData)
        }
        toast({
          title: "❌ Erro de Validação",
          description: "Campos obrigatórios não preenchidos. Verifique o formulário.",
          variant: "destructive",
        })
        return
      }
      
      await createAppointment(finalAppointmentData)
      
      toast({
        title: "✅ Sucesso",
        description: "Agendamento criado com sucesso!",
      })
      
      setIsNewAppointmentOpen(false)
      resetForm()
      await fetchAppointments() // Recarregar dados
      setLastUpdated(new Date()) // Atualizar timestamp
    } catch (error: any) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro ao criar agendamento:', error)
      }
      
      // Tratar diferentes tipos de erro do backend com mensagens específicas
      let errorMessage = "Erro ao criar agendamento. Tente novamente."
      
      if (error?.message) {
        if (error.message.includes('fechado')) {
          errorMessage = error.message
        } else if (error.message.includes('fora do funcionamento')) {
          errorMessage = error.message
        } else if (error.message.includes('conflito')) {
          errorMessage = error.message
        } else if (error.message.includes('passado')) {
          errorMessage = error.message
        } else {
          errorMessage = error.message
        }
      }
      
      // Capturar erros HTTP do backend (principal correção)
      if (error?.response?.data?.message) {
        errorMessage = error.response.data.message
      } else if (error?.status === 400 && error?.data?.message) {
        errorMessage = error.data.message
      }
      
      // Exibir erro no modal em vez de apenas toast
      setBackendError(errorMessage)
      
      // Também manter o toast para feedback geral
      toast({
        title: "❌ Erro ao Criar Agendamento",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsCreating(false)
    }
  }

  // Editar agendamento (função simples)
  const handleEditAppointment = (appointment: any) => {
    // Parse seguro do dateTime do banco (sem conversão UTC automática)
    const appointmentDate = parseDatabaseDateTime(appointment.dateTime)
    
    const formattedDate = toLocalDateString(appointmentDate)
    const formattedTime = extractTimeFromDateTime(appointment.dateTime)
    
    debugTimezone(appointmentDate, `Editando agendamento`)
    if (process.env.NODE_ENV === 'development') {
      console.log('🇧🇷 Dados para edição:', {
        appointmentDate: toLocalISOString(appointmentDate),
        formattedDate,
        formattedTime
      })
    }
    
    // Sanitizar notas removendo tokens internos antes de popular o formulário de edição
    const cleanedNotes = (appointment.notes || '')
      .toString()
      .replace(/\[(?:USE_CREDIT(?:_SERVICES|_PACKAGE)?|DEBITED_(?:CREDIT|PACKAGE))(?:[^\]]*)\]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()

    setNewAppointment({
      endUserId: appointment.endUserId || appointment.endUser?.id || "",
      professionalId: appointment.professionalId || "",
      serviceId: appointment.services?.[0]?.id || "", // pegar primeiro serviço por compatibilidade
      date: formattedDate,
      time: formattedTime,
      notes: cleanedNotes || ""
    })
    // 🆕 Multi-serviços
    try {
      const multi = (appointment.services || []).map((s: any) => s.id).filter(Boolean)
      setSelectedServices(multi)
    } catch {}
    
    setEditingAppointment(appointment)
    setIsNewAppointmentOpen(true) // Reutilizar o modal existente
  }

  // Atualizar agendamento existente com validação
  const handleUpdateAppointment = async () => {
    // Limpar erro anterior
    setBackendError(null)
    
    if (!(await validateForm()) || !editingAppointment) return

    setIsCreating(true)
    try {
      // Validação final antes de atualizar
      const appointmentData = {
        date: newAppointment.date,
        time: newAppointment.time,
        serviceId: newAppointment.serviceId,
        professionalId: newAppointment.professionalId || undefined
      }
      
      if (hasConflict(appointmentData)) {
        toast({
          title: "⚠️ Conflito Detectado",
          description: "Este horário foi ocupado por outro agendamento. Escolha outro horário.",
          variant: "destructive",
        })
        setNewAppointment(prev => ({...prev, time: ""}))
        return
      }

      // 🇧🇷 CORREÇÃO: Criar dateTime usando timezone brasileiro (agora direto)
      const appointmentDateTime = parseDateTime(newAppointment.date, newAppointment.time)
      debugTimezone(appointmentDateTime, 'Frontend - Atualizando agendamento')

      if (process.env.NODE_ENV === 'development') {
        console.log('🚨 CORREÇÃO UTC - Debug da data (UPDATE):', {
          inputDate: newAppointment.date,
          inputTime: newAppointment.time,
          localDateTime: appointmentDateTime.toString(),
          localISOString: toLocalISOString(appointmentDateTime) // ✅ Local
        })
      }

      // Sanitizar notas novamente no envio para garantir que nenhum token interno entre
      const cleanedFormNotes = (newAppointment.notes || '')
        .toString()
        .replace(/\[(?:USE_CREDIT(?:_SERVICES|_PACKAGE)?|DEBITED_(?:CREDIT|PACKAGE))(?:[^\]]*)\]/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim()

      const finalAppointmentData = {
        id: editingAppointment.id,
        endUserId: newAppointment.endUserId,
        services: selectedServices.length > 0 ? selectedServices : [newAppointment.serviceId],
        professionalId: newAppointment.professionalId || undefined,
        dateTime: toLocalISOString(appointmentDateTime),
        notes: cleanedFormNotes || undefined
      }

      if (process.env.NODE_ENV === 'development') {
        console.log('🔄 Atualizando agendamento:', finalAppointmentData)
        console.log('🔍 Debug do formulário (update):', {
          endUserId: newAppointment.endUserId,
          serviceId: newAppointment.serviceId,
          professionalId: newAppointment.professionalId,
          date: newAppointment.date,
          time: newAppointment.time,
          notes: newAppointment.notes
        })
      }
      await updateAppointment(finalAppointmentData)
      
      toast({
        title: "✅ Sucesso",
        description: "Agendamento atualizado com sucesso!",
      })
      
      setIsNewAppointmentOpen(false)
      setEditingAppointment(null)
      resetForm()
      await fetchAppointments() // Recarregar dados
      setLastUpdated(new Date()) // Atualizar timestamp
    } catch (error: any) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro ao atualizar agendamento:', error)
      }
      
      // Tratar diferentes tipos de erro do backend com mensagens específicas
      let errorMessage = "Erro ao atualizar agendamento. Tente novamente."
      
      if (error?.message) {
        if (error.message.includes('fechado')) {
          errorMessage = error.message
        } else if (error.message.includes('fora do funcionamento')) {
          errorMessage = error.message
        } else if (error.message.includes('conflito')) {
          errorMessage = error.message
        } else if (error.message.includes('passado')) {
          errorMessage = error.message
        } else {
          errorMessage = error.message
        }
      }
      
      // Capturar erros HTTP do backend
      if (error?.response?.data?.message) {
        errorMessage = error.response.data.message
      } else if (error?.status === 400 && error?.data?.message) {
        errorMessage = error.data.message
      }
      
      // Exibir erro no modal em vez de apenas toast
      setBackendError(errorMessage)
      
      toast({
        title: "❌ Erro ao Atualizar Agendamento",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsCreating(false)
    }
  }
  const handleCompleteAppointment = async (appointmentId: string) => {
    const appointment = appointments.find(apt => apt.id === appointmentId)
    if (!appointment) return

    // Buscar cobertura do agendamento
    let coverageInfo: { covered: boolean; coveredBy?: 'subscription' | 'package'; packageName?: string } | undefined
    try {
      const res = await fetch('/api/coverage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId })
      })
      if (res.ok) {
        const coverage = await res.json()
        if (coverage?.covered) {
          coverageInfo = {
            covered: true,
            coveredBy: coverage.coveredBy,
            packageName: coverage.packageName
          }
        }
      }
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('Erro ao buscar cobertura:', error)
      }
    }

    // Preparar dados do agendamento para o modal
    const appointmentData = {
      id: appointmentId,
      client: appointment.endUser?.name || 'Cliente',
      service: appointment.services?.map((s: any) => s.name).join(' + ') || 'Serviço',
      totalPrice: Number(appointment.totalPrice) || 0,
      time: extractTimeFromDateTime(appointment.dateTime),
      coverageInfo
    }

    setAppointmentToComplete(appointmentData)
    setIsPaymentModalOpen(true)
  }

  // Função para concluir agendamento com forma de pagamento e (opcional) produtos vendidos
  const handleCompleteWithPayment = async ({ paymentMethod, soldProducts }: { paymentMethod: string, soldProducts: Array<{ productId: string, quantity: number }> }) => {
    if (!appointmentToComplete) return

    setIsCompletingAppointment(true)
    try {
      // Usar o mesmo endpoint unificado do dashboard para concluir e registrar venda de produtos
      const resp = await fetch('/api/appointments', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: appointmentToComplete.id,
          status: 'COMPLETED',
          paymentMethod,
          paymentStatus: 'PAID',
          soldProducts
        })
      })
      const data = await resp.json()
      if (!resp.ok) {
        throw new Error(data?.message || data?.error || 'Erro ao concluir agendamento')
      }

      toast({
        title: "✅ Sucesso",
        description: (soldProducts?.length ? "Agendamento concluído com venda de produto registrada!" : "Agendamento concluído e pagamento registrado!"),
      })
      
      // Fechar modal e limpar estado
      setIsPaymentModalOpen(false)
      setAppointmentToComplete(null)
      
      // Recarregar dados da agenda
      const currentDateString = toLocalDateString(currentDate)
      const professionalParam = selectedProfessional === "todos" ? undefined : selectedProfessional
      const statusParam = selectedStatus === "todos" ? undefined : selectedStatus
      await fetchAppointments(currentDateString, statusParam, professionalParam)
      setLastUpdated(new Date()) // Atualizar timestamp
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('Erro ao concluir agendamento:', error)
      }
      toast({
        title: "❌ Erro",
        description: error instanceof Error ? error.message : "Erro ao concluir agendamento. Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setIsCompletingAppointment(false)
    }
  }

  // Abrir diálogo de confirmação para cancelar
  const handleCancelAppointment = async (appointmentId: string) => {
    const appointment = appointments.find(apt => apt.id === appointmentId)
    const clientName = appointment?.endUser?.name || 'Cliente'
    const serviceName = appointment?.services?.map((s: any) => s.name).join(' + ') || 'Serviço'
    
    setConfirmDialog({
      isOpen: true,
      type: 'cancel',
      appointmentId,
      clientName,
      serviceName
    })
  }

  // Confirmar ação do diálogo
  const handleConfirmAction = async () => {
    if (!confirmDialog.appointmentId || !confirmDialog.type) return

    try {
      if (confirmDialog.type === 'delete') {
        // ✅ EXCLUSÃO: Deletar agendamento permanentemente
        await deleteAppointment(confirmDialog.appointmentId)
        
        toast({
          title: "Sucesso",
          description: "Agendamento excluído com sucesso!",
        })
      } else if (confirmDialog.type === 'cancel') {
        // ✅ CANCELAMENTO: Cancelar agendamento
        await updateAppointment({ id: confirmDialog.appointmentId, status: 'CANCELLED' })
        
        toast({
          title: "Sucesso",
          description: "Agendamento cancelado com sucesso!",
        })
      }
      // Nota: A conclusão agora é feita através do modal de pagamento
      
      // ✅ Recarregar dados com os mesmos filtros aplicados
      const currentDateString = toLocalDateString(currentDate)
      const professionalParam = selectedProfessional === "todos" ? undefined : selectedProfessional
      const statusParam = selectedStatus === "todos" ? undefined : selectedStatus
      await fetchAppointments(currentDateString, statusParam, professionalParam)
      setLastUpdated(new Date()) // Atualizar timestamp
    } catch (error) {
      const actionText = confirmDialog.type === 'delete' ? 'excluir' : 'cancelar'
      
      toast({
        title: "Erro",
        description: `Erro ao ${actionText} agendamento`,
        variant: "destructive",
      })
    } finally {
      setConfirmDialog({
        isOpen: false,
        type: null,
        appointmentId: '',
        clientName: '',
        serviceName: ''
      })
    }
  }

  // Deletar agendamento permanentemente
  const handleDeleteAppointment = async (appointmentId: string) => {
    const appointment = appointments.find(apt => apt.id === appointmentId)
    const clientName = appointment?.endUser?.name || 'Cliente'
    const serviceName = appointment?.services?.map((s: any) => s.name).join(' + ') || 'Serviço'
    
    setConfirmDialog({
      isOpen: true,
      type: 'delete',
      appointmentId,
      clientName,
      serviceName
    })
  }

  // Formatar data para exibição
  const formatDate = (date: Date) => {
    return date.toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  }

  // Função para navegar entre datas
  const navigateDate = (direction: "prev" | "next") => {
    const newDate = new Date(currentDate)
    newDate.setDate(currentDate.getDate() + (direction === "next" ? 1 : -1))
    setCurrentDate(newDate)
  }

  // 🇧🇷 NOVO: Filtrar agendamentos por data, profissional e status (sem conversões UTC)
  const filteredAppointments = appointments.filter(appointment => {
    // Parse seguro do dateTime do banco (sem conversão UTC automática)
    const appointmentDate = parseDatabaseDateTime(appointment.dateTime)
    const aptDateString = toLocalDateString(appointmentDate) // YYYY-MM-DD
    const currentDateString = toLocalDateString(currentDate) // YYYY-MM-DD
    
    const matchesDate = aptDateString === currentDateString
    const matchesProfessional = selectedProfessional === "todos" || 
                               appointment.professionalId === selectedProfessional
    
    // Normalizar status para comparação (maiúsculo)
    const appointmentStatus = (appointment.status || '').toString().toUpperCase()
    const filterStatus = selectedStatus.toUpperCase()
    const matchesStatus = selectedStatus === "todos" || appointmentStatus === filterStatus
    
    return matchesDate && matchesProfessional && matchesStatus
  })

  // Status do agendamento - melhorado
  const getStatusBadge = (status: string) => {
    // Padronização de cores:
    // Confirmado: azul (igual badge "Novo" e dashboard)
    // Concluído: verde (igual dashboard)
    const statusMap = {
      CONFIRMED: { label: "Confirmado", variant: "default" as const, color: "bg-blue-500/10 text-blue-400 border border-blue-500/20" },
      IN_PROGRESS: { label: "Em andamento", variant: "default" as const, color: "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30" },
      COMPLETED: { label: "Concluído", variant: "secondary" as const, color: "bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30" },
      CANCELLED: { label: "Cancelado", variant: "destructive" as const, color: "bg-red-500/20 text-red-400 border border-red-500/30" },
      NO_SHOW: { label: "Não compareceu", variant: "destructive" as const, color: "bg-red-500/20 text-red-400 border border-red-500/30" },
    }
    return statusMap[status as keyof typeof statusMap] || { label: status, variant: "secondary" as const, color: "bg-gray-500/20 text-gray-300 border border-gray-500/30" }
  }

  // Função para verificar se data/hora já passou
  const isPastDateTime = (dateTime: string | Date) => {
    const appointmentDateTime = typeof dateTime === 'string' ? parseDatabaseDateTime(dateTime) : dateTime
    const now = new Date()
    return appointmentDateTime < now
  }

  // Função para obter a próxima disponibilidade
  const getNextAvailableTime = (serviceDuration: number, professionalId?: string, excludeAppointmentId?: string) => {
    const slots = generateTimeSlots()
    for (const slot of slots) {
      if (canScheduleService(slot, serviceDuration, professionalId, excludeAppointmentId)) {
        return slot
      }
    }
    return null
  }

  // ✅ CORRIGIDA: Função para verificar se um horário é passado
  const isTimeInPast = (date: string, time: string): boolean => {
    try {
      // ✅ CORREÇÃO: Usar mesma lógica de criação de data do resto do código
      const [year, month, day] = date.split('-').map(Number)
      const selectedDate = new Date(year, month - 1, day)
      
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      selectedDate.setHours(0, 0, 0, 0)
      
      // ✅ CORREÇÃO: Se é data futura, definitivamente não é passado
      if (selectedDate.getTime() > today.getTime()) {
        return false
      }
      
      // ✅ CORREÇÃO: Se é data passada, definitivamente é passado
      if (selectedDate.getTime() < today.getTime()) {
        return true
      }
      
      // ✅ Se é hoje, verificar o horário
      const [hours, minutes] = time.split(':').map(Number)
      const slotTime = new Date()
      slotTime.setHours(hours, minutes, 0, 0)
      const now = new Date()
      
      return slotTime < now
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('Erro ao verificar se horário é passado:', error)
      }
      return false
    }
  }

  // 🚀 NOVA: Função de disponibilidade usando regras de profissional
  const getAvailableTimeSlotsWithProfessionalRules = async (
    excludeAppointmentId?: string
  ): Promise<{ slots: string[]; usedProfessionalRules: boolean; fallbackReason?: string }> => {
    try {
      // Validações básicas
  if (selectedServices.length === 0 || !newAppointment.date || !newAppointment.professionalId) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 Professional rules: Dados insuficientes', {
            serviceId: selectedServices.length > 0,
            date: !!newAppointment.date,
            professionalId: !!newAppointment.professionalId
          })
        }
        return { slots: [], usedProfessionalRules: false, fallbackReason: 'Profissional, serviço ou data não selecionados' }
      }

      const selectedService = services.find(s => s.id === newAppointment.serviceId)
      if (!selectedService) {
        return { slots: [], usedProfessionalRules: false, fallbackReason: 'Serviço não encontrado' }
      }

      // Verificar se sistema está pronto
      if (!agendaAvailabilityReady) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 Professional rules: Sistema não inicializado')
        }
        return { slots: [], usedProfessionalRules: false, fallbackReason: 'Sistema de disponibilidade não inicializado' }
      }

      // Buscar slots usando regras do profissional
      const result = await getProfessionalAvailableSlots(
        newAppointment.professionalId,
        newAppointment.date,
        selectedService.duration || 30,
        true  // ✅ DASHBOARD: Permitir horários passados para agendamento retroativo
      )

      if (process.env.NODE_ENV === 'development') {
        console.log('✅ Professional schedules result:', {
          professionalId: newAppointment.professionalId,
          date: newAppointment.date,
          serviceDuration: selectedService.duration,
          slotsFound: result.slots.length,
          usedProfessionalRules: result.usedProfessionalRules,
          fallbackReason: result.fallbackReason,
          firstSlots: result.slots.slice(0, 3),
          lastSlots: result.slots.slice(-3)
        })
      }

      return result
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('❌ Erro em getAvailableTimeSlotsWithProfessionalRules:', error)
      }
      
      return { 
        slots: [], 
        usedProfessionalRules: false, 
        fallbackReason: error instanceof Error ? error.message : 'Erro desconhecido'
      }
    }
  }

  // 🔍 FUNÇÃO DE TESTE: Comparar lógica atual vs nova (apenas para desenvolvimento)
  const compareAvailabilityLogics = async (excludeAppointmentId?: string) => {
    if (process.env.NODE_ENV !== 'development') {
      return
    }

    try {
      // Nova lógica
      const newResult = await getAvailableTimeSlotsWithProfessionalRules(excludeAppointmentId)

      // Lógica atual - executar manualmente aqui para comparar
      let currentSlots: string[] = []
      if (newAppointment.serviceId && newAppointment.date) {
        const selectedService = services.find(s => s.id === newAppointment.serviceId)
        if (selectedService) {
          const [year, month, day] = newAppointment.date.split('-').map(Number)
          const selectedDate = new Date(year, month - 1, day)
          
          if (isEstablishmentOpen(selectedDate)) {
            const allSlots = generateTimeSlotsForDate(selectedDate)
            currentSlots = allSlots.filter((time: string) => {
              const testAppointment = {
                date: newAppointment.date,
                time: time,
                serviceId: newAppointment.serviceId,
                professionalId: newAppointment.professionalId || undefined
              }
              
              const hasConflictResult = hasConflict(testAppointment)
              const serviceDuration = selectedService.duration || 30
              const canSchedule = canScheduleService(time, serviceDuration, newAppointment.professionalId || undefined, excludeAppointmentId)
              
              return !hasConflictResult && canSchedule
            })
          }
        }
      }

      const professionalSlots = newResult.slots

      // Comparar resultados
      const slotsOnlyInCurrent = currentSlots.filter(slot => !professionalSlots.includes(slot))
      const slotsOnlyInProfessional = professionalSlots.filter(slot => !currentSlots.includes(slot))
      const commonSlots = currentSlots.filter(slot => professionalSlots.includes(slot))

      console.log('🔍 COMPARAÇÃO DE LÓGICAS:', {
        profissional: newAppointment.professionalId,
        data: newAppointment.date,
        servico: services.find(s => s.id === newAppointment.serviceId)?.name,
        duracao: services.find(s => s.id === newAppointment.serviceId)?.duration,
        resultados: {
          logicaAtual: {
            total: currentSlots.length,
            slots: currentSlots.slice(0, 5)
          },
          logicaProfissional: {
            total: professionalSlots.length,
            slots: professionalSlots.slice(0, 5),
            usou: newResult.usedProfessionalRules
          },
          diferenças: {
            comuns: commonSlots.length,
            apenasAtual: slotsOnlyInCurrent.length > 0 ? slotsOnlyInCurrent : 'nenhum',
            apenasProfissional: slotsOnlyInProfessional.length > 0 ? slotsOnlyInProfessional : 'nenhum'
          }
        }
      })

      if (slotsOnlyInCurrent.length > 0 || slotsOnlyInProfessional.length > 0) {
        console.warn('⚠️ DIFERENÇAS DETECTADAS entre lógicas de disponibilidade!')
      }

    } catch (error) {
      console.error('❌ Erro na comparação de lógicas:', error)
    }
  }

  // Função melhorada para obter horários disponíveis para o modal
  const getAvailableTimeSlots = async (excludeAppointmentId?: string): Promise<string[]> => {
    try {
  if (selectedServices.length === 0 || !newAppointment.date) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: Serviço ou data não selecionados')
        }
        return []
      }

  // Duração agregada de todos os serviços selecionados
  const aggregatedDuration = totalDuration || 30

      // Obter businessSlug do estabelecimento
      if (!businessSlug) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: businessSlug não disponível')
        }
        return []
      }

      // Usar profissional selecionado ou primeiro profissional disponível
      const professionalId = newAppointment.professionalId || professionalsData?.[0]?.id
      if (!professionalId) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: Nenhum profissional disponível')
        }
        return []
      }

      if (process.env.NODE_ENV === 'development') {
        console.log('🚀 Chamando API availability-v2 com:', {
          businessSlug,
          professionalId,
          date: newAppointment.date,
          serviceDuration: aggregatedDuration
        })
      }

      // Chamar API availability-v2 através do hook use-schedule
  let availableSlots = await getAvailableSlotsFromAPI(
        businessSlug,
        professionalId,
        newAppointment.date,
        aggregatedDuration,
        true
      )

      if (process.env.NODE_ENV === 'development') {
        console.log('✅ API availability-v2 retornou:', {
          totalSlots: availableSlots.length,
          firstSlots: availableSlots.slice(0, 5),
          containsSelectedTime: newAppointment.time ? availableSlots.includes(newAppointment.time) : 'N/A'
        })
      }

      // 🔧 AJUSTE: Garantir que, ao editar um agendamento, o horário original apareça como opção
      if (editingAppointment && newAppointment.time) {
        const currentTime = newAppointment.time
        if (!availableSlots.includes(currentTime)) {
          try {
            const serviceDuration = aggregatedDuration
            // Verificar se o horário ainda é válido (excluindo o próprio agendamento da checagem de conflito)
            const professionalForCheck = newAppointment.professionalId || professionalId
            const canKeepTime = canScheduleService(
              currentTime,
              serviceDuration,
              professionalForCheck,
              editingAppointment.id
            )

            // Verificar se o horário pertence aos slots do dia (respeitando horário de funcionamento)
            const [year, month, day] = newAppointment.date.split('-').map(Number)
            const dateObj = new Date(year, month - 1, day)
            const daySlots = generateTimeSlotsForDate(dateObj)

            if (canKeepTime && daySlots.includes(currentTime)) {
              availableSlots.push(currentTime)
              availableSlots.sort()
              if (process.env.NODE_ENV === 'development') {
                console.log(`🛠️ Horário original '${currentTime}' reinserido na lista (edição).`)
              }
            } else if (process.env.NODE_ENV === 'development') {
              console.log('⛔ Horário original não reinserido (conflito ou fora do horário de funcionamento)', {
                currentTime,
                canKeepTime,
                inDaySlots: daySlots.includes(currentTime)
              })
            }
          } catch (e) {
            if (process.env.NODE_ENV === 'development') {
              console.warn('⚠️ Falha ao tentar reinserir horário original na edição:', e)
            }
          }
        }

        // ✅ NOVO: Expandir lista com horários que só conflitam com o próprio agendamento original
        try {
          const serviceDuration = aggregatedDuration
          const professionalForCheck = newAppointment.professionalId || professionalId
          if (editingAppointment.dateTime) {
            const originalStart = parseDatabaseDateTime(editingAppointment.dateTime)
            const originalDuration = editingAppointment.duration || serviceDuration
            const originalEnd = new Date(originalStart.getTime() + originalDuration * 60000)

            const [year, month, day] = newAppointment.date.split('-').map(Number)
            const dateObj = new Date(year, month - 1, day)
            const daySlots = generateTimeSlotsForDate(dateObj)

            // Candidatos: todos os slots cujo intervalo [t, t+duracao) toca o intervalo original
            const timeToMinutes = (t: string) => { const [h,m] = t.split(':').map(Number); return h*60+m }
            const originalStartM = originalStart.getHours()*60 + originalStart.getMinutes()
            const originalEndM = originalEnd.getHours()*60 + originalEnd.getMinutes()

            const candidateSlots = daySlots.filter(t => {
              const startM = timeToMinutes(t)
              const endM = startM + serviceDuration
              return (startM < originalEndM) && (endM > originalStartM) // sobrepõe original
            })

            let added = 0
            for (const slot of candidateSlots) {
              if (availableSlots.includes(slot)) continue
              // Validar ignorando o próprio agendamento
              const ok = canScheduleService(slot, serviceDuration, professionalForCheck, editingAppointment.id)
              if (ok) {
                availableSlots.push(slot)
                added++
              }
            }
            if (added > 0) {
              availableSlots.sort()
              if (process.env.NODE_ENV === 'development') {
                console.log(`🔄 Slots adicionais habilitados na edição (sobrepondo original): +${added}`, candidateSlots.slice(0,10))
              }
            }
          }
        } catch (e) {
          if (process.env.NODE_ENV === 'development') {
            console.warn('⚠️ Falha ao expandir slots de edição:', e)
          }
        }
      }

      // 🔒 Pós-processamento: Remover slots que não possuem intervalo completo livre até próximo agendamento
      try {
        const dayAppointments = appointments
          .filter(apt => {
            if (!apt.dateTime) return false
            const aptDate = parseDatabaseDateTime(apt.dateTime)
            return toLocalDateString(aptDate) === newAppointment.date && apt.professionalId === professionalId && (apt.status !== 'CANCELLED' && apt.status !== 'cancelled')
          })
          .map(apt => {
            const start = parseDatabaseDateTime(apt.dateTime)
            const duration = apt.duration || apt.services?.reduce((sum:number,s:any)=>sum+(s.duration||0),0) || 30
            const end = new Date(start.getTime() + duration * 60000)
            return { start, end }
          })
          .sort((a,b)=>a.start.getTime()-b.start.getTime())

        // Função util para verificar se janela [slotStart, slotStart+aggregatedDuration) cruza algum agendamento
        const slotFits = (slotTime: string) => {
          const [h,m] = slotTime.split(':').map(Number)
          const [year,month,day] = newAppointment.date.split('-').map(Number)
            const slotStart = new Date(year, month-1, day, h, m, 0, 0)
          const slotEnd = new Date(slotStart.getTime() + aggregatedDuration*60000)
          return !dayAppointments.some(ap => slotStart < ap.end && slotEnd > ap.start)
        }

        const filtered = availableSlots.filter(slotFits)
        if (filtered.length !== availableSlots.length && process.env.NODE_ENV==='development') {
          console.log('🔧 Pós-processamento de multi-serviços removeu slots incompletos', { antes: availableSlots.length, depois: filtered.length })
        }
        availableSlots = filtered
      } catch(e) {
        if (process.env.NODE_ENV==='development') console.warn('⚠️ Falha pós-processamento multi-serviços', e)
      }

      return availableSlots
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro ao obter horários da API availability-v2:', error)
      }
      // Fallback para lógica local em caso de erro
      return await getAvailableTimeSlotsLocalFallback(excludeAppointmentId)
    }
  }

  // 🔄 Função fallback usando lógica local (mantida para casos de erro)
  const getAvailableTimeSlotsLocalFallback = async (excludeAppointmentId?: string): Promise<string[]> => {
    try {
      // � MONITORAMENTO: Comparar lógicas em desenvolvimento
      if (process.env.NODE_ENV === 'development' && newAppointment.professionalId) {
        // Executar comparação em background (não bloquear)
        compareAvailabilityLogics(excludeAppointmentId).catch(err => 
          console.warn('Erro na comparação de lógicas:', err)
        )
      }

      // �🚀 NOVA LÓGICA: Tentar usar regras de profissional primeiro
      if (newAppointment.professionalId) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚀 Tentando usar regras de profissional...')
        }

        const professionalResult = await getAvailableTimeSlotsWithProfessionalRules(excludeAppointmentId)
        
        if (professionalResult.usedProfessionalRules) {
          if (process.env.NODE_ENV === 'development') {
            console.log('✅ Usando regras de profissional:', {
              slots: professionalResult.slots.length,
              firstSlots: professionalResult.slots.slice(0, 3)
            })
          }
          return professionalResult.slots
        } else {
          if (process.env.NODE_ENV === 'development') {
            console.warn('⚠️ Fallback para lógica atual. Motivo:', professionalResult.fallbackReason)
          }
        }
      }

      // 🔄 LÓGICA ATUAL: Fallback seguro (mantida inalterada)
  if (selectedServices.length === 0 || !newAppointment.date) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: Serviço ou data não selecionados')
        }
        return []
      }
      
      const selectedService = services.find(s => s.id === newAppointment.serviceId)
      if (!selectedService) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: Serviço não encontrado')
        }
        return []
      }
      
      // Criar date usando valores locais para evitar problemas de fuso horário
      const [year, month, day] = newAppointment.date.split('-').map(Number)
      const selectedDate = new Date(year, month - 1, day)
      
      if (process.env.NODE_ENV === 'development') {
        console.log('🔍 getAvailableTimeSlots Debug:', {
          inputDate: newAppointment.date,
          selectedDate: selectedDate.toString(),
          dayOfWeek: selectedDate.getDay()
        })
      }
      
      // Verificar se o estabelecimento está aberto no dia
      if (!isEstablishmentOpen(selectedDate)) {
        if (process.env.NODE_ENV === 'development') {
          console.log('🚫 getAvailableTimeSlots: Estabelecimento fechado')
        }
        return []
      }
      
      // ✅ PERMITIR datas passadas para retroagendamento no dashboard
      // Não bloquear mais datas passadas - permitir retroagendamento
      
      // Gerar slots para a data específica
      const allSlots = generateTimeSlotsForDate(selectedDate)
      if (process.env.NODE_ENV === 'development') {
        console.log(`🔍 getAvailableTimeSlots: ${allSlots.length} slots gerados para ${selectedDate.toDateString()}`)
      }
      
      // ✅ MODIFICAÇÃO: Permitir horários passados com indicador visual
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      selectedDate.setHours(0, 0, 0, 0)
      
      // Se é hoje, marcar quais horários já passaram (mas ainda incluí-los)
      const now = new Date()
      const isToday = selectedDate.getTime() === today.getTime()
      
      // ✅ NÃO filtrar horários passados - incluir todos para retroagendamento
      const allAvailableSlots = allSlots
      
      if (process.env.NODE_ENV === 'development') {
        console.log(`🔍 getAvailableTimeSlots: ${allAvailableSlots.length} slots incluindo passados`)
      }
      
      // Filtrar slots que não têm conflito
      const availableSlots = allAvailableSlots.filter((time: string) => {
        const testAppointment = {
          date: newAppointment.date,
          time: time,
          serviceId: newAppointment.serviceId,
          professionalId: newAppointment.professionalId || undefined
        }
        
        const hasConflictResult = hasConflict(testAppointment)
        
        // Verificar se há tempo suficiente para o serviço
        const serviceDuration = selectedService.duration || 30
        const canSchedule = canScheduleService(time, serviceDuration, newAppointment.professionalId || undefined, excludeAppointmentId)
        
        return !hasConflictResult && canSchedule
      })
      
      // 🔧 CORREÇÃO: Garantir que o horário atual do agendamento sendo editado esteja sempre na lista
      if (excludeAppointmentId && editingAppointment && newAppointment.time) {
        const currentTime = newAppointment.time
        // Se o horário atual não está na lista de disponíveis, adicioná-lo
        if (!availableSlots.includes(currentTime)) {
          // Verificar se o horário está dentro dos slots válidos do dia
          if (allAvailableSlots.includes(currentTime)) {
            availableSlots.push(currentTime)
            // Ordenar os horários
            availableSlots.sort()
            
            if (process.env.NODE_ENV === 'development') {
              console.log(`✅ Horário atual do agendamento (${currentTime}) adicionado à lista de disponíveis`)
            }
          }
        }

        // ✅ NOVO: Expandir opções perto do horário original (sobreposição apenas com ele)
        try {
          if (editingAppointment.dateTime) {
            const originalStart = parseDatabaseDateTime(editingAppointment.dateTime)
            const duration = editingAppointment.duration || (services.find(s => s.id === newAppointment.serviceId)?.duration) || 30
            const originalEnd = new Date(originalStart.getTime() + duration * 60000)
            const timeToMinutes = (t: string) => { const [h,m] = t.split(':').map(Number); return h*60+m }
            const origStartM = originalStart.getHours()*60 + originalStart.getMinutes()
            const origEndM = originalEnd.getHours()*60 + originalEnd.getMinutes()
            const candidateSlots = allAvailableSlots.filter(t => {
              const startM = timeToMinutes(t); const endM = startM + duration; return (startM < origEndM) && (endM > origStartM)
            })
            let added = 0
            for (const slot of candidateSlots) {
              if (availableSlots.includes(slot)) continue
              if (canScheduleService(slot, duration, newAppointment.professionalId || undefined, excludeAppointmentId)) {
                availableSlots.push(slot); added++
              }
            }
            if (added>0) { availableSlots.sort(); if (process.env.NODE_ENV==='development') console.log(`🔄 Slots adicionais (fallback edição): +${added}`) }
          }
        } catch (e) { if (process.env.NODE_ENV==='development') console.warn('⚠️ Falha expandindo slots fallback edição:', e) }
      }
      
      if (process.env.NODE_ENV === 'development') {
        console.log(`✅ getAvailableTimeSlotsLocalFallback: ${availableSlots.length} slots disponíveis finais`)
      }
      
      return availableSlots
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('🚫 Erro ao obter horários disponíveis (fallback):', error)
      }
      return []
    }
  }

  // Função para verificar se uma data selecionada está fechada e exibir informações adequadas
  const getDateStatus = (checkDate?: string) => {
    const dateToCheck = checkDate || newAppointment.date
    
    if (!dateToCheck) {
      return { isOpen: null, message: null, dayConfig: null }
    }
    
    // Criar date usando valores locais para evitar problemas de fuso horário
    const [year, month, day] = dateToCheck.split('-').map(Number)
    const selectedDate = new Date(year, month - 1, day)
    
    const isOpen = isEstablishmentOpen(selectedDate)
    const dayConfig = getWorkingHoursForDay(selectedDate)
    
    // 🇧🇷 CORREÇÃO: Usar função brasileira para obter nome do dia - MESMA usada no hook
    const dayNameBR = getBrazilDayNameEn(selectedDate)
    
    if (process.env.NODE_ENV === 'development') {
      console.log('🔍 getDateStatus Debug DETALHADO:', {
        dateToCheck,
        selectedDate: selectedDate.toString(),
        dayOfWeek: selectedDate.getDay(),
        dayNameBR,
        dayNameLocal: selectedDate.toLocaleDateString('pt-BR', { weekday: 'long' }),
        dayConfig,
        isOpen,
        workingHoursAvailable: workingHours?.length || 0,
        allWorkingHours: workingHours?.map(wh => ({
          dayOfWeek: wh.dayOfWeek,
          isActive: wh.isActive,
          startTime: wh.startTime,
          endTime: wh.endTime
        })) || [],
        establishmentOpenResult: isEstablishmentOpen(selectedDate),
        debugDate: `Sexta-feira: ${selectedDate.getDay() === 5 ? 'SIM' : 'NÃO'}`
      })
    }
    
    if (!isOpen) {
      const dayName = selectedDate.toLocaleDateString('pt-BR', { weekday: 'long' })
      return {
        isOpen: false,
        message: `Estabelecimento fechado ${dayName}`,
        dayConfig: null
      }
    }
    
    return {
      isOpen: true,
      message: `Funcionamento: ${dayConfig.startTime} às ${dayConfig.endTime}`,
      dayConfig
    }
  }

  if (appointmentsLoading || clientsLoading || servicesLoading || establishmentLoading || workingHoursLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#10b981] mx-auto"></div>
          <p className="mt-2 text-[#71717a]">Carregando agenda...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">Agenda</h1>
            <p className="text-sm md:text-base text-tymer-muted">Gerencie seus agendamentos</p>
            {lastUpdated && (
              <p className="text-xs text-[#71717a] mt-1">
                Última atualização: {lastUpdated.toLocaleString('pt-BR')}
              </p>
            )}
          </div>
          
          {/* ✅ DESKTOP: Layout horizontal - ordem original (Atualizar primeiro) */}
          <div className="hidden md:flex items-center gap-2 lg:ml-auto">
            <Button 
              onClick={handleRefreshData}
              disabled={isRefreshing}
              variant="outline"
              size="sm"
              className="border-tymer-border hover:bg-tymer-border/50 text-xs md:text-sm text-foreground"
            >
              <RefreshCw className={`w-3 h-3 md:w-4 md:h-4 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Atualizando...' : 'Atualizar'}
            </Button>
            
            <Button 
              onClick={() => setIsNewAppointmentOpen(true)}
              className="bg-primary hover:bg-primary/90 text-xs md:text-sm text-white"
            >
              <Plus className="w-3 h-3 md:w-4 md:h-4 mr-1.5" />
              Novo Agendamento
            </Button>
          </div>

          {/* ✅ MOBILE: Igual estrutura WhatsApp */}
          <div className="md:hidden lg:ml-auto w-full lg:w-auto">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3 items-center">
              <Button 
                onClick={() => setIsNewAppointmentOpen(true)}
                className="bg-primary hover:bg-primary/90 text-sm w-full lg:w-auto flex items-center justify-center gap-2 text-white"
              >
                <Plus className="w-4 h-4" />
                Novo Agendamento
              </Button>
              
              <Button 
                onClick={handleRefreshData}
                disabled={isRefreshing}
                variant="outline"
                size="sm"
                className="border-tymer-border hover:bg-tymer-border/50 text-sm w-full lg:w-auto flex items-center justify-center gap-2 text-foreground"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                {isRefreshing ? 'Atualizando...' : 'Atualizar'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Cards de Estatísticas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 md:gap-4">
    <Card className="bg-tymer-card border-tymer-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
  <div className="p-2 bg-tymer-balon rounded-lg">
  <Calendar className="w-5 h-5 text-tymer-icon" />
              </div>
              <div>
        <p className="text-sm md:text-sm text-tymer-muted">
                  Agendamentos Hoje
                  {selectedProfessional !== "todos" && (
          <span className="ml-1 text-xs text-tymer-muted">
                      • {professionalsData?.find(p => p.id === selectedProfessional)?.name || 'Profissional'}
                    </span>
                  )}
                </p>
        <p className="text-xl md:text-2xl font-bold text-foreground">{dayStats.appointmentsToday}</p>
              </div>
            </div>
          </CardContent>
        </Card>

    <Card className="bg-tymer-card border-tymer-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-tymer-balon rounded-lg">
                <CheckCircle className="w-5 h-5 text-tymer-icon" />
              </div>
              <div>
        <p className="text-sm md:text-sm text-tymer-muted">
                  Concluídos
                  {selectedProfessional !== "todos" && (
          <span className="ml-1 text-xs text-tymer-muted">
                      • {professionalsData?.find(p => p.id === selectedProfessional)?.name || 'Profissional'}
                    </span>
                  )}
                </p>
        <p className="text-xl md:text-2xl font-bold text-foreground">{dayStats.completed}</p>
              </div>
            </div>
          </CardContent>
        </Card>

    <Card className="bg-tymer-card border-tymer-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-tymer-balon rounded-lg">
                <AlertCircle className="w-5 h-5 text-tymer-icon" />
              </div>
              <div>
        <p className="text-sm md:text-sm text-tymer-muted">
                  Pendentes
                  {selectedProfessional !== "todos" && (
          <span className="ml-1 text-xs text-tymer-muted">
                      • {professionalsData?.find(p => p.id === selectedProfessional)?.name || 'Profissional'}
                    </span>
                  )}
                </p>
        <p className="text-xl md:text-2xl font-bold text-foreground">{dayStats.pending}</p>
              </div>
            </div>
          </CardContent>
        </Card>

    <Card className="bg-tymer-card border-tymer-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-tymer-balon rounded-lg">
                <Users className="w-5 h-5 text-tymer-icon" />
              </div>
              <div>
        <p className="text-sm md:text-sm text-tymer-muted">
                  Taxa de Ocupação
                  {selectedProfessional !== "todos" && (
          <span className="ml-1 text-xs text-tymer-muted">
                      • {professionalsData?.find(p => p.id === selectedProfessional)?.name || 'Profissional'}
                    </span>
                  )}
                </p>
        <p className="text-xl md:text-2xl font-bold text-foreground">{dayStats.occupancyRate}%</p>
              </div>
            </div>
          </CardContent>
        </Card>

    <Card className="bg-tymer-card border-tymer-border">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-tymer-balon rounded-lg">
                <span className="text-tymer-icon font-bold text-lg">R$</span>
              </div>
              <div>
                <p className="text-sm md:text-sm text-tymer-muted">
                  {isCollaborator ? 'Ganhos Hoje' : 'Receita Hoje'}
                  {selectedProfessional !== "todos" && (
          <span className="ml-1 text-xs text-tymer-muted">
                      • {professionalsData?.find(p => p.id === selectedProfessional)?.name || 'Profissional'}
                    </span>
                  )}
                </p>
        <p className="text-xl md:text-2xl font-bold text-foreground">
                  {new Intl.NumberFormat('pt-BR', { 
                    style: 'currency', 
                    currency: 'BRL' 
                  }).format(dayStats.revenueToday)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Controles de navegação */}
      <div className="flex flex-col gap-4 md:flex-row md:justify-between md:items-center">
        {/* Navegação de data - sempre no topo em mobile */}
        <div className="flex items-center justify-center gap-4 md:justify-start">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigateDate("prev")}
            className="border-[#27272a] hover:bg-[#27272a] h-10 w-10 md:h-12 md:w-12"
          >
            <ChevronLeft className="w-4 h-4 md:w-5 md:h-5" />
          </Button>
          
          <div className="text-center">
            <h2 className="text-base md:text-lg xl:text-xl font-semibold text-foreground whitespace-nowrap">
              {formatDate(currentDate)}
            </h2>
          </div>
          
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigateDate("next")}
            className="border-[#27272a] hover:bg-[#27272a] h-10 w-10 md:h-12 md:w-12"
          >
            <ChevronRight className="w-4 h-4 md:w-5 md:h-5" />
          </Button>
        </div>

        {/* Filtros - stack em mobile, inline em desktop */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
          {/* Ocultar seletor de profissional para colaboradores */}
          {!isCollaborator && (
            <Select value={selectedProfessional} onValueChange={setSelectedProfessional}>
              <SelectTrigger className="w-full md:w-48 bg-tymer-card border-tymer-border text-foreground h-10 text-sm">
                <SelectValue placeholder="Filtrar por profissional" />
              </SelectTrigger>
              <SelectContent className="bg-tymer-card border-tymer-border text-foreground">
                <SelectItem value="todos">Todos os profissionais</SelectItem>
                {professionalsData?.map((professional) => (
                  <SelectItem key={professional.id} value={professional.id}>
                    {professional.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

        <Select value={selectedStatus} onValueChange={setSelectedStatus}>
          <SelectTrigger className="w-full md:w-48 bg-tymer-card border-tymer-border text-foreground h-10 text-sm">
            <SelectValue placeholder="Filtrar por status" />
          </SelectTrigger>
          <SelectContent className="bg-tymer-card border-tymer-border text-foreground">
            <SelectItem value="todos">Todos os status</SelectItem>
            <SelectItem value="CONFIRMED">Confirmado</SelectItem>
            <SelectItem value="IN_PROGRESS">Em andamento</SelectItem>
            <SelectItem value="COMPLETED">Concluído</SelectItem>
            <SelectItem value="CANCELLED">Cancelado</SelectItem>
            <SelectItem value="NO_SHOW">Não compareceu</SelectItem>
          </SelectContent>
        </Select>
        </div>
      </div>

      {/* Agenda de Horários */}
      <Card className="bg-[#18181b] border-[#27272a]">
        <CardHeader>
          <CardTitle className="text-[#ededed] text-base md:text-lg">Grade de Horários</CardTitle>
          <CardDescription className="text-[#a1a1aa] text-sm md:text-sm">
            {(() => {
              const dayConfig = getWorkingHoursForDay(currentDate)
              if (!dayConfig.isOpen) {
                const dayName = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' })
                return `Estabelecimento fechado ${dayName}`
              }
              const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0
                ? Number(establishment.slotInterval)
                : 5
              return `Grade de ${interval} em ${interval} minutos - Funcionamento: ${dayConfig.startTime} às ${dayConfig.endTime}`
            })()}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-96 md:max-h-96 overflow-y-auto">
            {generateTimeSlots().map((time) => {
              const isOccupied = isTimeSlotOccupied(time, selectedProfessional === "todos" ? undefined : selectedProfessional)
              // ✅ CORREÇÃO: Agrupar agendamentos cujo horário de INÍCIO cai dentro da janela do slot [slotStart, slotEnd)
              const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0
                ? Number(establishment.slotInterval)
                : 5
              const timeToMinutes = (t: string) => {
                const [h, m] = t.split(':').map(Number)
                return h * 60 + m
              }
              const slotStartMin = timeToMinutes(time)
              const slotEndMin = slotStartMin + interval
              const appointmentsAtTime = filteredAppointments.filter(apt => {
                try {
                  const aptStart = extractTimeFromDateTime(apt.dateTime)
                  const aptMin = timeToMinutes(aptStart)
                  // Início do agendamento dentro do bucket
                  return aptMin >= slotStartMin && aptMin < slotEndMin
                } catch {
                  return false
                }
              })

              return (
                <div
                  key={time}
                  className={`flex flex-col sm:flex-row sm:items-start sm:justify-between p-3 md:p-4 border-b border-[#27272a] hover:bg-[#27272a]/50 transition-colors 
                    ${appointmentsAtTime.length > 0 ? 'bg-blue-500/10' : 
                      isOccupied ? 'bg-red-500/10' : 'bg-[#10b981]/5'} 
                    ${appointmentsAtTime.length > 1 ? 'min-h-[120px]' : ''}
                    mb-3 sm:mb-0 mx-2 sm:mx-0 rounded-lg sm:rounded-none border-l-4 sm:border-l-0 border-l-[#10b981]/30 sm:border-l-transparent`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 flex-1">
                    {/* Hora com destaque mobile - ícone de relógio e separação visual */}
                    <div className="flex sm:block items-center justify-center sm:justify-start gap-2 sm:gap-0 w-full sm:w-16 sm:mt-1">
                      {/* Ícone de relógio apenas em mobile */}
                      <Clock className="w-4 h-4 text-white sm:hidden" />
                      <div className="text-[#ededed] font-medium text-center sm:text-left text-base sm:text-sm md:text-lg">
                        {time}
                      </div>
                    </div>
                    
                    {/* Separação visual sutil apenas em mobile */}
                    <div className="w-full h-px bg-gradient-to-r from-[#27272a] via-[#10b981]/20 to-[#27272a] sm:hidden"></div>
                    {appointmentsAtTime.length > 0 ? (
                      <div className="flex-1 space-y-2">
                        {appointmentsAtTime.map((appointment, index) => (
                          <div key={appointment.id} className={`flex items-start gap-2 sm:gap-3 ${index > 0 ? 'pt-2 border-t border-[#27272a]' : ''}`}>
                            <div 
                              className={`w-3 h-3 rounded-full flex-shrink-0 mt-1 ${getStatusBadge(appointment.status).color}`}
                            ></div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[#ededed] font-medium text-sm md:text-base truncate">
                                {appointment.endUser?.name || appointment.clientName || 'Cliente'}
                              </p>
                              <p className="text-[#a1a1aa] text-xs md:text-sm break-words">
                                {appointment.services?.map((s: any) => s.name).join(' + ') || appointment.serviceName || 'Serviço'} 
                                <span className="text-[#10b981]"> • {appointment.duration || 30}min</span>
                                {/* ✅ SEMPRE exibir profissional quando houver professionalId */}
                                {appointment.professionalId && (
                                  <span className="block sm:inline">
                                    {` • ${
                                      appointment.professional?.name || 
                                      appointment.professionalName || 
                                      professionalsData?.find(p => p.id === appointment.professionalId)?.name ||
                                      `Prof. ${appointment.professionalId.substring(0, 8)}`
                                    }`}
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-[#71717a]">
                                Status: {getStatusBadge(appointment.status).label}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : isOccupied ? (
                      <div className="flex items-center gap-2 sm:gap-3 flex-1">
                        <div className="w-3 h-3 bg-red-500 rounded-full flex-shrink-0"></div>
                        <p className="text-red-400 text-xs md:text-base">Ocupado (dentro de outro agendamento)</p>
                        {(() => {
                          // Mostrar breve info do agendamento que cobre este slot (primeiro que abrange a janela)
                          const interval = establishment?.slotInterval && Number(establishment.slotInterval) > 0 ? Number(establishment.slotInterval) : 5
                          const timeToMinutes = (t: string) => { const [h,m]=t.split(':').map(Number); return h*60+m }
                          const slotStartMin = timeToMinutes(time)
                          const slotEndMin = slotStartMin + interval
                          const covering = filteredAppointments.find(apt => {
                            try {
                              if (apt.status === 'CANCELLED' || apt.status === 'cancelled') return false
                              const aptStart = extractTimeFromDateTime(apt.dateTime)
                              const aptStartMin = timeToMinutes(aptStart)
                              // duração
                              let dur = apt.duration || 30
                              if (!dur && Array.isArray(apt.services) && apt.services.length>0) {
                                dur = apt.services.reduce((s:any,sv:any)=>s+(Number(sv.duration)||0),0) || 30
                              }
                              const aptEndMin = aptStartMin + dur
                              return aptStartMin < slotEndMin && aptEndMin > slotStartMin
                            } catch { return false }
                          })
                          if (!covering) return null
                          return (
                            <span className="text-[11px] md:text-xs text-[#a1a1aa] ml-2 truncate">
                              {covering.endUser?.name || covering.clientName || 'Cliente'} • {covering.services?.map((s:any)=>s.name).join(' + ') || covering.serviceName || 'Serviço'}
                            </span>
                          )
                        })()}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 sm:gap-3 flex-1">
                        <div className="w-3 h-3 bg-[#10b981] rounded-full flex-shrink-0"></div>
                        <p className="text-[#10b981] text-xs md:text-base">Disponível - Clique para agendar</p>
                      </div>
                    )}
                  </div>
                  
                  {appointmentsAtTime.length === 0 && !isOccupied && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 mt-2 sm:mt-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-[#10b981] text-[#10b981] hover:bg-[#10b981] hover:text-white w-full sm:w-auto text-xs md:text-sm md:px-4 md:py-2"
                        onClick={() => {
                          setNewAppointment(prev => ({...prev, time, date: toLocalDateString(currentDate)}))
                          setIsNewAppointmentOpen(true)
                        }}
                      >
                        <Plus className="w-3 h-3 md:w-5 md:h-5 mr-1" />
                        Agendar
                      </Button>
                      
                      {/* Mostrar sugestão de próximo horário disponível se houver serviço selecionado */}
                      {newAppointment.serviceId && (
                        (() => {
                          const selectedService = services.find(s => s.id === newAppointment.serviceId)
                          if (selectedService) {
                            const nextAvailable = getNextAvailableTime(
                              selectedService.duration || 30,
                              newAppointment.professionalId || undefined
                            )
                            if (nextAvailable && nextAvailable !== time) {
                              return (
                                <span className="text-xs text-[#a1a1aa] text-center sm:text-left">
                                  Próximo: {nextAvailable}
                                </span>
                              )
                            }
                          }
                          return null
                        })()
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Lista de agendamentos */}
      <div className="space-y-4">
        {filteredAppointments.length === 0 ? (
          <Card className="bg-[#18181b] border-[#27272a]">
            <CardContent className="p-8 text-center">
              <Calendar className="w-12 h-12 text-[#71717a] mx-auto mb-4" />
              <p className="text-[#a1a1aa]">Nenhum agendamento para este dia</p>
            </CardContent>
          </Card>
        ) : (
          filteredAppointments.map((appointment) => {
            const status = getStatusBadge(appointment.status)
            // Parse seguro do dateTime do banco (sem conversão UTC automática)
            const appointmentTime = extractTimeFromDateTime(appointment.dateTime) // HH:mm sem UTC
            // Cálculo de comissão (snapshot -> previsão usando regras de assinatura quando aplicável -> fallback pct padrão)
            const grossAmount = Number(appointment.totalPrice || 0)
            // 🧮 Produtos vendidos (snapshot salvo no agendamento)
            const sold = Array.isArray((appointment as any)?.soldProducts)
              ? ((appointment as any).soldProducts as Array<{ salePrice?: number; quantity?: number; name?: string }>)
              : []
            const productsTotal = sold.reduce((s, it) => s + (Number(it?.salePrice ?? 0) * Number(it?.quantity ?? 0)), 0)
            const generalTotal = grossAmount + productsTotal
            let commissionAmount = 0
            const snap = (appointment as any)?.commissionEarned
            if (snap !== undefined && snap !== null && !isNaN(parseFloat(String(snap)))) {
              // Se já há snapshot (agendamento concluído), usar sempre
              commissionAmount = parseFloat(String(snap))
            } else {
              // Previsão: se a cobertura prevista é por assinatura, aplicar regra de assinatura do profissional
              const cov = coverageById[appointment.id]
              const token: string | undefined = (appointment as any)?.coverageToken
              const shouldUseSubscriptionRule = !!(
                appointment.status !== 'COMPLETED' && (
                  (cov?.covered && cov.coveredBy === 'subscription') ||
                  (token && typeof token === 'string' && token.startsWith('SUB:'))
                )
              )

              if (shouldUseSubscriptionRule) {
                // Buscar tipo/valor de comissão de assinatura no profissional do agendamento
                const profInline: any = (appointment as any)?.professional || null
                const profFromList: any = appointment.professionalId && Array.isArray(professionalsData)
                  ? professionalsData.find(p => p.id === appointment.professionalId)
                  : null

                const subTypeRaw = (profInline?.subscriptionCommissionType ?? profFromList?.subscriptionCommissionType) as string | undefined
                const subValRaw = (profInline?.subscriptionCommissionValue ?? profFromList?.subscriptionCommissionValue) as number | string | undefined

                const subValNum = subValRaw !== undefined && subValRaw !== null && !isNaN(parseFloat(String(subValRaw)))
                  ? parseFloat(String(subValRaw))
                  : null

                if ((subTypeRaw === 'FIXED' || subTypeRaw === 'PERCENTAGE') && subValNum !== null) {
                  if (subTypeRaw === 'FIXED') {
                    commissionAmount = parseFloat(Number(subValNum).toFixed(2))
                  } else {
                    // PERCENTAGE: valor em porcentagem (ex: 50 => 50%)
                    commissionAmount = parseFloat((grossAmount * (subValNum / 100)).toFixed(2))
                  }
                } else {
                  // Fallback para percentual padrão caso algo esteja ausente
                  let pct: number | null = null
                  const pctRaw = profInline?.commissionPercentage ?? profFromList?.commissionPercentage
                  if (pctRaw !== undefined && pctRaw !== null && !isNaN(parseFloat(String(pctRaw)))) {
                    pct = parseFloat(String(pctRaw))
                  }
                  if (pct !== null) {
                    commissionAmount = parseFloat((grossAmount * pct).toFixed(2))
                  }
                }
              } else {
                // Sem cobertura por assinatura prevista: usar percentual padrão do profissional (fração ex: 0.3)
                let pct: number | null = null
                const pctRaw = (appointment as any)?.professional?.commissionPercentage
                if (pctRaw !== undefined && pctRaw !== null && !isNaN(parseFloat(String(pctRaw)))) {
                  pct = parseFloat(String(pctRaw))
                } else if (appointment.professionalId && Array.isArray(professionalsData)) {
                  const prof = professionalsData.find(p => p.id === appointment.professionalId)
                  const profPct = prof?.commissionPercentage
                  if (profPct !== undefined && profPct !== null && !isNaN(parseFloat(String(profPct)))) {
                    pct = parseFloat(String(profPct))
                  }
                }
                if (pct !== null) {
                  commissionAmount = parseFloat((grossAmount * pct).toFixed(2))
                }
              }
            }

            return (
              <Card key={appointment.id} className="bg-[#18181b] border-[#27272a]">
                <CardContent className="p-3 md:p-4">
                  <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-3 md:gap-0">
                    <div className="flex-1">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-white" />
                          <span className="font-semibold text-[#ededed] text-lg md:text-base">{appointmentTime}</span>
                        </div>
                        {/* Badge de status padronizado com cores específicas (Confirmado azul, Concluído verde) */}
                        <Badge
                          // Removido variant para evitar override do bg padrão; usamos classes customizadas
                          className={`w-fit text-xs px-2 py-1 rounded-full font-medium border ${status.color}`}
                        >
                          {status.label}
                        </Badge>
                        {/* Badge de forma de pagamento (apenas para concluídos) */}
                        {appointment.status === 'COMPLETED' && (() => {
                          const pm = (appointment as any).paymentMethod as string | undefined
                          let label = 'Pagamento'
                          let color = 'bg-zinc-700/20 text-zinc-300 border-zinc-600/30'
                          let Icon: any = null
                          if (pm === 'CASH') {
                            label = 'Dinheiro'
                            color = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            Icon = DollarSign
                          } else if (pm === 'PIX') {
                            label = 'PIX'
                            color = 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                            Icon = Smartphone
                          } else if (pm === 'CARD') {
                            label = 'Cartão'
                            color = 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                            Icon = CreditCard
                          } else if (pm === 'PREPAID') {
                            label = 'Pré‑pago'
                            color = 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                            Icon = Star
                          }
                          return (
                            <Badge className={`w-fit text-xs px-2 py-1 rounded-full font-medium border flex items-center gap-1 ${color}`}>
                              {Icon ? <Icon className="w-3 h-3" /> : null}
                              {label}
                            </Badge>
                          )
                        })()}
                        {/* Badges de cobertura/origem de pagamento - lógica inteligente */}
                        {(() => {
                          // Se concluído com paymentSource definido, mostrar badge definitivo
                          if (appointment.status === 'COMPLETED' && appointment.paymentSource) {
                            return (
                              <Badge className={`w-fit text-xs px-2 py-1 rounded-full font-medium border ${appointment.paymentSource === 'SUBSCRIPTION' ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-purple-500/15 text-purple-300 border-purple-500/30'} flex items-center gap-1`}>
                                {appointment.paymentSource === 'SUBSCRIPTION' ? (
                                  <>
                                    <span>⭐</span>
                                    Pago: Assinatura
                                  </>
                                ) : (
                                  <>
                                    <span>⭐</span>
                                    Pago: Pacote
                                  </>
                                )}
                              </Badge>
                            )
                          }
                          
                          // Se concluído MAS sem paymentSource, usar coverage como fallback
                          if (appointment.status === 'COMPLETED') {
                            const cov = coverageById[appointment.id]
                            if (cov?.covered) {
                              return (
                                <Badge className={`w-fit text-xs px-2 py-1 rounded-full font-medium border ${cov.coveredBy === 'subscription' ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-purple-500/15 text-purple-300 border-purple-500/30'} flex items-center gap-1`}>
                                  <span>⭐</span>
                                  {cov.coveredBy === 'subscription' ? 'Assinatura cobriu' : 'Pacote cobriu'}
                                </Badge>
                              )
                            }
                          }

                          // Não concluído: preferir cobertura em tempo real
                          const cov = coverageById[appointment.id]
                          if (cov?.covered) {
                            return (
                              <Badge className={`w-fit text-xs px-2 py-1 rounded-full font-medium border ${cov.coveredBy === 'subscription' ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-purple-500/15 text-purple-300 border-purple-500/30'}`}>
                                {cov.coveredBy === 'subscription' ? 'Coberto por assinatura' : 'Crédito de pacote'}
                              </Badge>
                            )
                          }

                          // Fallback visual: usar token persistente do agendamento
                          const token: string | undefined = (appointment as any).coverageToken
                          if (token && typeof token === 'string') {
                            if (token.startsWith('SUB:')) {
                              return (
                                <Badge className="w-fit text-xs px-2 py-1 rounded-full font-medium border bg-sky-500/15 text-sky-300 border-sky-500/30">
                                  Assinatura (marcado)
                                </Badge>
                              )
                            }
                            if (token.startsWith('PKG:')) {
                              return (
                                <Badge className="w-fit text-xs px-2 py-1 rounded-full font-medium border bg-purple-500/15 text-purple-300 border-purple-500/30">
                                  Pacote (marcado)
                                </Badge>
                              )
                            }
                          }

                          return null
                        })()}
                      </div>
                      
                      <div className="space-y-2">
                        <p className="text-[#ededed] text-sm md:text-base">
                          <strong className="text-[#a1a1aa]">Cliente:</strong> {appointment.endUser?.name}
                        </p>
                        <p className="text-[#a1a1aa] text-sm md:text-base">
                          <strong>Serviço:</strong> {appointment.services?.map((s: any) => s.name).join(' + ') || 'Serviço'}
                        </p>
                        {/* Badge de cobertura para agendamentos NÃO concluídos (previsão) */}
                        {appointment.status !== 'COMPLETED' && appointment.status !== 'CANCELLED' && (() => {
                          const cov = coverageById[appointment.id]
                          if (!cov?.covered) return null
                          return (
                            <div className="flex flex-wrap gap-2 mt-1">
                              <Badge className="text-xs px-2 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30 flex items-center gap-1">
                                <span>💡</span>
                                {cov.coveredBy === 'subscription' ? 'Assinatura pode cobrir' : 'Pacote pode cobrir'}
                              </Badge>
                            </div>
                          )
                        })()}
                        {/* ✅ SEMPRE exibir profissional - versão simplificada para debug */}
                        <p className="text-[#a1a1aa] text-sm md:text-base">
                          <strong>Profissional:</strong> {
                            appointment.professionalId ? (
                              appointment.professional?.name || 
                              appointment.professionalName || 
                              professionalsData?.find(p => p.id === appointment.professionalId)?.name ||
                              `Profissional (ID: ${appointment.professionalId})`
                            ) : (
                              <span className="text-red-400">Não informado</span>
                            )
                          }
                        </p>
                        {/* Comissão do colaborador (mostrar também para não concluídos, exceto cancelados) */}
                        {isCollaborator && appointment.status !== 'CANCELLED' && (
                          <p className="text-[#a1a1aa] text-sm md:text-base">
                            <strong>{appointment.status === 'COMPLETED' ? 'Sua Comissão' : 'Sua Comissão (prevista)'}:</strong> {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(commissionAmount || 0)}
                          </p>
                        )}

                        {(() => {
                          const raw = (appointment.notes || '').toString()
                          // Remover marcadores internos [USE_CREDIT...], [DEBITED_...]
                          const cleaned = raw
                            .replace(/\[(?:USE_CREDIT(?:_SERVICES|_PACKAGE)?|DEBITED_(?:CREDIT|PACKAGE)|SUBSCRIPTION_COVERED|PACKAGE_(?:COVERED|ELIGIBLE))(?:[^\]]*)\]/g, '')
                            .replace(/\s{2,}/g, ' ') // compactar espaços
                            .trim()
                          if (!cleaned) return null
                          return (
                            <p className="text-[#a1a1aa] text-sm md:text-base">
                              <strong>Observações:</strong> {cleaned}
                            </p>
                          )
                        })()}
                        {/* 🧾 Produtos Vendidos (detalhe) */}
                        {(() => {
                          if (!sold || sold.length === 0) return null
                          return (
                            <div className="mt-3 pt-3 border-t border-[#27272a]">
                              <h4 className="text-[#ededed] font-medium text-sm mb-2">Produtos Vendidos</h4>
                              <ul className="space-y-1">
                                {sold.map((it, idx) => {
                                  const lineTotal = Number(it?.salePrice ?? 0) * Number(it?.quantity ?? 0)
                                  const name = it?.name || 'Produto'
                                  const qty = Number(it?.quantity ?? 0)
                                  return (
                                    <li key={idx} className="text-xs text-[#a1a1aa] flex justify-between">
                                      <span>{name} ({qty}x)</span>
                                      <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(lineTotal)}</span>
                                    </li>
                                  )
                                })}
                              </ul>
                              <div className="mt-2 text-xs text-[#ededed] flex justify-between">
                                <span>Total Produtos</span>
                                <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(productsTotal)}</span>
                              </div>
                              <div className="text-xs text-[#ededed] flex justify-between">
                                <span>Total Geral do Atendimento</span>
                                <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(generalTotal)}</span>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    </div>

                    {/* Seção de preço e duração - móvel: abaixo do conteúdo, desktop: lado direito */}
                    <div className="flex flex-row md:flex-col justify-between md:items-end gap-3">
                      <div className="flex flex-col md:text-right">
                        {(() => {
                          const notesText = (appointment.notes || '').toString()
                          // Mostrar o total geral (serviço + produtos)
                          const displayAmount = generalTotal
                          if (isCollaborator && appointment.status !== 'CANCELLED') {
                            return (
                              <div className="space-y-0.5">
                                <p className="text-xs text-[#71717a]">Bruto: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(displayAmount)}</p>
                                <p className="text-[#10b981] font-semibold text-lg md:text-base">{appointment.status === 'COMPLETED' ? 'Comissão' : 'Comissão (prevista)'}: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(commissionAmount || 0)}</p>
                              </div>
                            )
                          }
                          return (
                            <div className="flex flex-col items-start md:items-end">
                              <p className="text-[#10b981] font-semibold text-lg md:text-base">
                                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(displayAmount)}
                              </p>
                              {productsTotal > 0 && (
                                <p className="text-xs text-[#a1a1aa] mt-0.5">(Serviço: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(grossAmount)} + Produtos: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(productsTotal)})</p>
                              )}
                            </div>
                          )
                        })()}
                        <p className="text-[#a1a1aa] text-sm">
                          {appointment.duration || 0} min
                        </p>
                      </div>

                      {/* Botões de ação - móvel: em linha, desktop: em linha também */}
                      <div className="flex gap-1 md:gap-2 flex-wrap">
                        {appointment.status !== 'COMPLETED' && appointment.status !== 'CANCELLED' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleCompleteAppointment(appointment.id)}
                              className="border-[#10b981] text-[#10b981] hover:bg-[#10b981] hover:text-white p-2 md:px-3"
                              title="Concluir agendamento"
                            >
                              <Check className="w-3 h-3 md:w-4 md:h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleCancelAppointment(appointment.id)}
                              className="border-red-500 text-red-500 hover:bg-red-500 hover:text-white p-2 md:px-3"
                              title="Cancelar agendamento"
                            >
                              <X className="w-3 h-3 md:w-4 md:h-4" />
                            </Button>
                          </>
                        )}
                        
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditAppointment(appointment)}
                          className="border-[#27272a] hover:bg-[#27272a] p-2 md:px-3"
                          title="Editar agendamento"
                        >
                          <Edit3 className="w-3 h-3 md:w-4 md:h-4" />
                        </Button>
                        
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeleteAppointment(appointment.id)}
                          className="border-red-500 text-red-500 hover:bg-red-500 hover:text-white p-2 md:px-3"
                          title="Excluir agendamento"
                        >
                          <Trash2 className="w-3 h-3 md:w-4 md:h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })
        )}
      </div>

      {/* Modal de novo agendamento */}
      <Dialog open={isNewAppointmentOpen} onOpenChange={(open)=>{ if(!open){ setIsNewAppointmentOpen(false); setEditingAppointment(null); resetForm(); } }}>
        <DialogContent
          onOpenAutoFocus={(e) => { e.preventDefault() }}
          className="bg-[#18181b] border-[#27272a] text-[#ededed] w-[calc(100vw-2rem)] max-w-md sm:w-full sm:max-w-2xl mx-auto h-full sm:h-auto sm:max-h-[90vh] flex flex-col p-0"
        >
          {/* Header responsivo */}
          <div className="border-b border-[#27272a] pb-3 md:pb-4 px-4 sm:px-6 pt-4 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 md:p-2 rounded-lg bg-primary/20 border border-primary/30">
                  <Calendar className="w-4 h-4 md:w-5 md:h-5 text-primary" />
                </div>
                <h2 className="text-[#ededed] text-base md:text-xl font-semibold">
                  {editingAppointment ? 'Editar Agendamento' : 'Novo Agendamento'}
                </h2>
              </div>
            </div>
            <p className="text-[#71717a] text-sm hidden md:block mt-1">
              {editingAppointment ? 'Atualize os dados do agendamento' : 'Preencha os dados do agendamento'}
            </p>
          </div>

          {/* Conteúdo scroll */}
          <div className="space-y-4 md:space-y-6 mt-3 md:mt-4 overflow-y-auto flex-1 px-4 sm:px-6">
              {/* Exibir erro do backend */}
              {backendError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                  <div className="flex items-center gap-2">
                    <span className="text-red-400">⚠️</span>
                    <p className="text-red-400 text-sm font-medium">{backendError}</p>
                  </div>
                </div>
              )}
              
              {/* Seção de Cliente */}
              <div className="p-3 md:p-4 rounded-lg border border-primary/30 bg-primary/10">
                <div className="flex items-center gap-2 mb-2 md:mb-3">
                  <div className="w-1.5 h-1.5 md:w-2 md:h-2 bg-primary rounded-full"></div>
                  <h3 className="text-[#ededed] font-medium text-sm md:text-base">Cliente</h3>
                </div>
                
                <div>
                  <Label htmlFor="client" className="text-[#ededed] text-sm font-medium">
                    Buscar Cliente *
                  </Label>
                  <div className="relative mt-2" data-client-dropdown>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717a]" />
                      <Input
                        placeholder="Buscar cliente por nome, telefone ou email..."
                        value={clientSearchTerm}
                        onChange={(e) => {
                          setClientSearchTerm(e.target.value)
                          setIsClientDropdownOpen(true)
                        }}
                        onFocus={() => setIsClientDropdownOpen(true)}
                        className="bg-[#27272a]/50 md:bg-[#18181b] border-[#3f3f46] md:border-[#27272a] text-[#ededed] h-12 md:h-11 text-base md:text-sm pl-10 pr-10"
                      />
                      <ChevronDown 
                        className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717a] cursor-pointer" 
                        onClick={() => setIsClientDropdownOpen(!isClientDropdownOpen)}
                      />
                    </div>
                    
                    {/* Cliente selecionado */}
                    {newAppointment.endUserId && (
                      <div className="mt-2 flex items-center justify-between bg-primary/10 border border-primary/30 rounded-lg p-2">
                        <div className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-primary" />
                          <span className="text-[#ededed] text-sm">
                            {clients.find(c => c.id === newAppointment.endUserId)?.name} - {clients.find(c => c.id === newAppointment.endUserId)?.phone}
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setNewAppointment(prev => ({...prev, endUserId: ""}))
                            setClientSearchTerm("")
                          }}
                          className="h-6 w-6 p-0 hover:bg-red-500/20"
                        >
                          <X className="h-3 w-3 text-red-400" />
                        </Button>
                      </div>
                    )}
                    
                    {/* Dropdown de resultados */}
                    {isClientDropdownOpen && (
                      <div className="absolute z-[70] w-full mt-1 bg-[#18181b] border border-[#27272a] rounded-lg shadow-xl max-h-64 overflow-y-auto">
                        {!clientSearchTerm && (
                          <div className="p-3 text-center text-[#71717a] text-sm">Digite para buscar clientes</div>
                        )}
                        {clientSearchTerm && clientSearchLoading && (
                          <div className="p-3 text-center text-[#71717a] text-xs">Buscando...</div>
                        )}
                        {clientSearchTerm && !clientSearchLoading && (
                          <>
                            {/* Grupo: Clientes Cadastrados */}
                            <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wide text-[#71717a] font-medium">Clientes Cadastrados</div>
                            {groupedClientResults.registeredClients.length > 0 ? (
                              groupedClientResults.registeredClients.map((c: any) => (
                                <div key={c.id} className="px-3 py-2 hover:bg-[#27272a] cursor-pointer text-sm border-b border-[#27272a]/40"
                                  onClick={() => { setNewAppointment(p=>({...p,endUserId:c.id})); setClientSearchTerm(c.name); setIsClientDropdownOpen(false) }}>
                                  <div className="flex flex-col">
                                    <span className="text-[#ededed] font-medium flex items-center gap-2">{c.name}{c.isWalkIn === false && <span className="text-[10px] px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">Reg</span>}</span>
                                    {c.phone && <span className="text-[#71717a] text-xs">{c.phone}</span>}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="px-3 py-2 text-[#3f3f46] text-xs">Nenhum cadastrado</div>
                            )}

                            {/* Grupo: Clientes de Balcão */}
                            <div className="px-3 pt-3 pb-1 text-[10px] uppercase tracking-wide text-[#71717a] font-medium">Clientes de Balcão</div>
                            {groupedClientResults.walkInClients.length > 0 ? (
                              groupedClientResults.walkInClients.map((c: any) => (
                                <div key={c.id} className="px-3 py-2 hover:bg-[#27272a] cursor-pointer text-sm border-b border-[#27272a]/40"
                                  onClick={() => { setNewAppointment(p=>({...p,endUserId:c.id})); setClientSearchTerm(c.name); setIsClientDropdownOpen(false) }}>
                                  <div className="flex flex-col">
                                    <span className="text-[#ededed] font-medium flex items-center gap-2">{c.name}<span className="text-[10px] px-1 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">Balcão</span></span>
                                    {c.phone && <span className="text-[#71717a] text-xs">{c.phone}</span>}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="px-3 py-2 text-[#3f3f46] text-xs">Nenhum de balcão</div>
                            )}

                            {/* Opção de criação rápida */}
                            {clientSearchTerm && (
                              <button
                                type="button"
                                onClick={handleQuickCreateWalkIn}
                                disabled={quickCreatingClient}
                                className="w-full text-left px-3 py-3 bg-[#27272a] hover:bg-[#323238] text-emerald-400 text-sm font-medium flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {quickCreatingClient ? 'Criando...' : `➕ Adicionar "${clientSearchTerm}" como Cliente de Balcão`}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Seção de Serviço e Profissional */}
              <div className="space-y-3 md:space-y-4">
                <div className="flex items-center gap-2 md:hidden">
                  <div className="w-1.5 h-1.5 bg-blue-400 rounded-full"></div>
                  <h3 className="text-[#ededed] font-medium text-sm">Serviço & Profissional</h3>
                </div>
                
                <div className="space-y-3 md:space-y-4">
                  <div>
                    <Label className="text-[#ededed] text-sm font-medium flex items-center justify-between">
                      <span>Serviços *</span>
                      {selectedServices.length > 0 && (
                        <span className="text-xs text-emerald-400 font-normal">{selectedServices.length} selecionado(s)</span>
                      )}
                    </Label>
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => setShowServicePicker(v=>!v)}
                        className="w-full text-left bg-[#27272a]/50 md:bg-[#18181b] border border-[#3f3f46] md:border-[#27272a] rounded-md px-3 py-3 md:py-2.5 text-base md:text-sm flex items-center justify-between gap-2 hover:bg-[#27272a] transition"
                      >
                        <span className="truncate flex-1">
                          {selectedServices.length === 0 ? 'Selecione serviços' : services.filter(s=>selectedServices.includes(s.id)).map(s=>s.name).join(' + ')}
                        </span>
                        <span className="text-xs text-[#71717a] whitespace-nowrap ml-2">
                          {totalDuration}min • {formatCurrency((isCoveredBySubscription || (usePackageCredit && availableCredits>0)) ? 0 : totalPrice)}
                        </span>
                      </button>
                      {showServicePicker && (
                        <div data-service-picker className="mt-2 max-h-64 overflow-y-auto border border-[#27272a] rounded-md bg-[#18181b] divide-y divide-[#27272a]">
                          {services.map(service => {
                            const checked = selectedServices.includes(service.id)
                            return (
                              <label key={service.id} className="flex items-start gap-3 p-3 hover:bg-[#27272a] cursor-pointer text-sm">
                                <input
                                  type="checkbox"
                                  className="mt-1 accent-emerald-500"
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedServices(prev => {
                                      if (prev.includes(service.id)) return prev.filter(id=>id!==service.id)
                                      return [...prev, service.id]
                                    })
                                  }}
                                />
                                <div className="flex flex-col flex-1 min-w-0">
                                  <span className="text-[#ededed] font-medium leading-tight">{service.name}</span>
                                  <span className="text-xs text-[#71717a]">
                                    {formatCurrency(service.price)} • {service.duration || 0}min
                                  </span>
                                </div>
                              </label>
                            )
                          })}
                          {services.length === 0 && (
                            <div className="p-3 text-xs text-center text-[#71717a]">Nenhum serviço cadastrado</div>
                          )}
                          <div className="p-3 flex flex-col gap-2 bg-[#27272a]/50">
                            <div className="flex items-center justify-between">
                              <span className="text-xs text-[#a1a1aa]">Total: {totalDuration}min • {formatCurrency((isCoveredBySubscription || (usePackageCredit && availableCredits>0)) ? 0 : totalPrice)}</span>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setShowServicePicker(false)}
                                className="h-7 px-2 text-xs border-[#3f3f46] hover:bg-[#323238]"
                              >Fechar</Button>
                            </div>
                            {newAppointment.endUserId && newAppointment.serviceId && (
                              <div className="flex items-center gap-2">
                                {isCoveredBySubscription ? (
                                  <span className="text-xs text-emerald-400">
                                    {coverageMessage || 'Coberto por assinatura'}
                                  </span>
                                ) : (
                                  <>
                                    <Switch
                                      checked={usePackageCredit && availableCredits > 0}
                                      disabled={creditInfoLoading || availableCredits === 0}
                                      onCheckedChange={(v)=> setUsePackageCredit(!!v && availableCredits>0)}
                                    />
                                    <span className="text-xs text-[#ededed]">
                                      {creditInfoLoading ? 'Verificando créditos...'
                                        : availableCredits > 0
                                          ? `Usar 1 crédito (${availableCredits} disponível${availableCredits>1?'s':''}${creditExpiresAt?`, ${creditExpiryIsCycle ? 'ciclo até' : 'validade'} ${creditExpiresAt.toLocaleDateString('pt-BR')}`:''})`
                                          : 'Sem créditos para este combo'}
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="professional" className="text-[#ededed] text-sm font-medium">
                      Profissional *
                    </Label>
                    <Select 
                      value={newAppointment.professionalId} 
                      onValueChange={(value) => {
                        setNewAppointment(prev => ({...prev, professionalId: value}))
                      }}
                    >
                      <SelectTrigger className="bg-[#27272a]/50 md:bg-[#18181b] border-[#3f3f46] md:border-[#27272a] text-[#ededed] md:h-11 text-base md:text-sm mt-2 min-h-[48px]">
                        <SelectValue placeholder="Selecione um profissional" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#18181b] border-[#27272a]" position="popper" sideOffset={4}>
                        {professionalsData?.map((professional) => (
                          <SelectItem key={professional.id} value={professional.id} className="text-base md:text-sm text-[#ededed] hover:bg-[#27272a] focus:bg-[#27272a] h-12 md:h-10">
                            <div className="flex flex-col items-start">
                              <span className="font-medium">{professional.name}</span>
                              <span className="text-xs text-emerald-400 md:text-[#71717a]">{professional.specialty}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Seção de Data e Horário */}
              <div className="space-y-3 md:space-y-4">
                <div className="flex items-center gap-2 md:hidden">
                  <div className="w-1.5 h-1.5 bg-purple-400 rounded-full"></div>
                  <h3 className="text-[#ededed] font-medium text-sm">Data & Horário</h3>
                </div>
                
                {/* Layout otimizado para mobile */}
                <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="date" className="text-[#ededed] text-sm font-medium">
                      Data *
                    </Label>
                    <Input
                      id="date"
                      type="date"
                      value={newAppointment.date}
                      onChange={(e) => {
                        setNewAppointment(prev => ({...prev, date: e.target.value, time: ""}))
                      }}
                      className="bg-[#27272a]/50 md:bg-[#18181b] border-[#3f3f46] md:border-[#27272a] text-[#ededed] h-12 md:h-11 text-base md:text-sm w-full min-w-0 block"
                      style={{ colorScheme: 'dark' }}
                    />
                    {newAppointment.date && (
                      <div className="mt-2">
                        {(() => {
                          const dateStatus = getDateStatus()
                          if (dateStatus.isOpen === false) {
                            return (
                              <p className="text-xs text-red-400 flex items-start gap-1">
                                <span className="flex-shrink-0">❌</span>
                                <span className="break-words leading-tight">{dateStatus.message}</span>
                              </p>
                            )
                          } else if (dateStatus.isOpen === true) {
                            return (
                              <p className="text-xs text-[#10b981] flex items-start gap-1">
                                <span className="flex-shrink-0">✅</span>
                                <span className="break-words leading-tight">{dateStatus.message}</span>
                              </p>
                            )
                          }
                          return null
                        })()}
                      </div>
                    )}
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="time" className="text-[#ededed] text-sm font-medium">
                      Horário *
                    </Label>
                    <Select 
                      value={newAppointment.time} 
                      onValueChange={(value) => {
                        setNewAppointment(prev => ({...prev, time: value}))
                      }}
                      disabled={!newAppointment.date || selectedServices.length === 0 || !newAppointment.professionalId || !getDateStatus().isOpen}
                    >
                      <SelectTrigger className="bg-[#27272a]/50 md:bg-[#18181b] border-[#3f3f46] md:border-[#27272a] text-[#ededed] md:h-11 text-base md:text-sm w-full min-w-0 min-h-[48px]">
                        <SelectValue placeholder={
                          !newAppointment.date ? "Data primeiro" :
                          selectedServices.length === 0 ? "Serviço primeiro" :
                          !newAppointment.professionalId ? "Profissional primeiro" :
                          !getDateStatus().isOpen ? "Fechado" :
                          "Selecione horário"
                        } />
                      </SelectTrigger>
                      <SelectContent className="bg-[#18181b] border-[#27272a] max-h-60 z-[60]" position="popper" sideOffset={4}>
                        {loadingTimeSlots ? (
                          <div className="p-3 text-center text-[#a1a1aa] text-sm">
                            Carregando horários...
                          </div>
                        ) : availableTimeSlots.length > 0 ? (
                          availableTimeSlots.map((time: string) => {
                            const isPast = isTimeInPast(newAppointment.date, time)
                            return (
                              <SelectItem key={time} value={time} className="text-base md:text-sm text-[#ededed] hover:bg-[#27272a] focus:bg-[#27272a] h-10 md:h-8">
                                <div className="flex items-center justify-between w-full">
                                  <span>{isPast ? '⏱️ ' : ''}{time}</span>
                                  {isPast && <span className="text-xs text-[#a1a1aa] ml-2">(retroativo)</span>}
                                </div>
                              </SelectItem>
                            )
                          })
                        ) : (
                          <div className="p-3 text-center text-[#a1a1aa] text-sm">
                            {!newAppointment.date ? "Selecione uma data" :
                             selectedServices.length === 0 ? "Selecione serviços" :
                             !getDateStatus().isOpen ? "Estabelecimento fechado" :
                             "Nenhum horário disponível"
                            }
                          </div>
                        )}
                      </SelectContent>
                    </Select>
                    {newAppointment.date && selectedServices.length > 0 && (
                      <div className="mt-1 space-y-1">
                        <p className="text-xs text-[#a1a1aa] break-words leading-tight">
                          {loadingTimeSlots ? 'Carregando horários...' : 
                           getDateStatus().isOpen ? 
                            `${availableTimeSlots.length} horários disponíveis` : 
                            'Estabelecimento fechado neste dia'
                          }
                        </p>
                        {!loadingTimeSlots && availableTimeSlots.some((time: string) => isTimeInPast(newAppointment.date, time)) && (
                          <p className="text-xs text-[#d97706] flex items-start gap-1">
                            <span className="flex-shrink-0">⏱️</span>
                            <span className="break-words leading-tight">Horários com ⏱️ são retroativos</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Observações */}
              <div className="space-y-2">
                <Label htmlFor="notes" className="text-[#ededed] text-sm font-medium">
                  Observações
                </Label>
                <Textarea
                  id="notes"
                  placeholder="Observações sobre o agendamento..."
                  value={newAppointment.notes}
                  onChange={(e) => setNewAppointment(prev => ({...prev, notes: e.target.value}))}
                  className="bg-[#27272a]/50 md:bg-[#18181b] border-[#3f3f46] md:border-[#27272a] text-[#ededed] min-h-20 md:min-h-20 max-h-24 md:max-h-none overflow-y-auto md:overflow-y-visible text-base md:text-sm resize-none mt-2"
                />
              </div>
          </div>

          {/* Botões responsivos */}
          <div className="flex gap-3 p-4 sm:p-6 flex-shrink-0 pt-4 md:pt-2 border-t border-[#27272a] sm:border-t-0">
              {selectedServices.length > 0 && (
                <div className="hidden md:flex flex-col justify-center pr-2 text-xs text-[#a1a1aa] w-40">
                  <span>Total: {totalDuration}min</span>
                  <span>{formatCurrency((isCoveredBySubscription || (usePackageCredit && availableCredits>0)) ? 0 : totalPrice)}</span>
                </div>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setIsNewAppointmentOpen(false)
                  setEditingAppointment(null)
                  resetForm()
                }}
                className="flex-1 border-[#3f3f46] text-[#ededed] md:text-[#71717a] hover:bg-[#27272a] hover:border-[#52525b] md:hover:text-[#ededed] transition-all duration-200 h-12 md:h-10 text-base md:text-sm font-medium"
              >
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  if (process.env.NODE_ENV === 'development') {
                    console.log('🔍 Botão clicado - Estado atual:', {
                      endUserId: newAppointment.endUserId,
                      serviceId: newAppointment.serviceId,
                      date: newAppointment.date,
                      time: newAppointment.time,
                      isEditing: !!editingAppointment
                    })
                  }
                  if (editingAppointment) {
                    handleUpdateAppointment()
                  } else {
                    handleCreateAppointment()
                  }
                }}
                disabled={
                  !newAppointment.endUserId ||
                  selectedServices.length === 0 ||
                  !newAppointment.professionalId ||
                  !newAppointment.date ||
                  !newAppointment.time ||
                  isCreating ||
                  isValidating ||
                  !getDateStatus().isOpen
                }
                className="flex-1 bg-primary hover:bg-primary/80 text-primary-foreground shadow-lg shadow-primary/20 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed h-12 md:h-10 text-base md:text-sm font-medium flex items-center justify-center"
              >
                <span className="text-center truncate">
                  {isCreating ? (
                    editingAppointment ? 'Atualizando...' : 'Criando...'
                  ) : isValidating ? (
                    'Validando...'
                  ) : !getDateStatus().isOpen ? (
                    <span className="block">
                      <span className="hidden sm:inline">Estabelecimento Fechado</span>
                      <span className="sm:hidden">Fechado</span>
                    </span>
                  ) : (
                    editingAppointment ? 'Salvar Alterações' : 'Criar Agendamento'
                  )}
                </span>
              </Button>
          </div>
        </DialogContent>
      </Dialog>

  {/* Dialog de Confirmação */}
  <Dialog open={confirmDialog.isOpen} onOpenChange={(open) => {
      if (!open) {
        setConfirmDialog({
          isOpen: false,
          type: null,
          appointmentId: '',
          clientName: '',
          serviceName: ''
        })
      }
    }}>
      <DialogContent className="bg-[#18181b] border-[#27272a] text-[#ededed] w-[calc(100vw-2rem)] max-w-md sm:w-full sm:max-w-lg mx-auto h-auto sm:max-h-[90vh] flex flex-col rounded-xl">
          {/* Header Fixo */}
          <DialogHeader className="border-b border-[#27272a] pb-3 md:pb-4 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                confirmDialog.type === 'cancel' 
                  ? 'bg-gradient-to-br from-amber-500 to-amber-600' 
                  : 'bg-gradient-to-br from-red-500 to-red-600'
              }`}>
                {confirmDialog.type === 'cancel' ? (
                  <XCircle className="w-5 h-5 text-white" />
                ) : (
                  <Trash2 className="w-5 h-5 text-white" />
                )}
              </div>
              <div className="flex-1">
                <DialogTitle className="text-[#ededed] text-lg md:text-xl font-semibold">
                  {confirmDialog.type === 'cancel' ? 'Cancelar Agendamento' : 'Excluir Agendamento'}
                </DialogTitle>
                <DialogDescription className="text-[#a1a1aa] text-sm md:text-base">
                  {confirmDialog.type === 'cancel'
                    ? 'Tem certeza que deseja cancelar este agendamento?'
                    : 'Tem certeza que deseja excluir este agendamento permanentemente? Esta ação não pode ser desfeita.'
                  }
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          
          {/* Conteúdo com informações do agendamento */}
          <div className="overflow-y-auto flex-1 px-4 sm:px-6 py-4">
            <div className={`bg-gradient-to-br p-3 md:p-4 rounded-lg border space-y-3 md:space-y-4 ${
              confirmDialog.type === 'cancel'
                ? 'from-amber-500/10 to-amber-600/5 border-amber-500/20'
                : 'from-red-500/10 to-red-600/5 border-red-500/20'
            }`}>
              <div className="flex items-center gap-2 mb-2 md:mb-3">
                <div className={`w-1.5 h-1.5 md:w-2 md:h-2 rounded-full ${
                  confirmDialog.type === 'cancel' ? 'bg-amber-400' : 'bg-red-400'
                }`}></div>
                <h3 className="text-[#ededed] font-medium text-sm md:text-base">Detalhes do Agendamento</h3>
              </div>
              
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="text-[#71717a] text-xs md:text-sm">Cliente</label>
                  <div className={`border rounded-md px-3 py-2.5 text-[#ededed] text-sm md:text-base font-medium ${
                    confirmDialog.type === 'cancel'
                      ? 'bg-[#27272a]/70 border-amber-500/30'
                      : 'bg-[#27272a]/70 border-red-500/30'
                  }`}>
                    {confirmDialog.clientName}
                  </div>
                </div>
                
                <div className="space-y-2">
                  <label className="text-[#71717a] text-xs md:text-sm">Serviço</label>
                  <div className={`border rounded-md px-3 py-2.5 text-[#ededed] text-sm md:text-base ${
                    confirmDialog.type === 'cancel'
                      ? 'bg-[#27272a]/70 border-amber-500/30'
                      : 'bg-[#27272a]/70 border-red-500/30'
                  }`}>
                    {confirmDialog.serviceName}
                  </div>
                </div>
                
                {confirmDialog.type === 'delete' && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-md p-3 mt-3">
                    <p className="text-red-400 text-xs md:text-sm">
                      ⚠️ Este agendamento será removido permanentemente do sistema e não poderá ser recuperado.
                    </p>
                  </div>
                )}
                
                {confirmDialog.type === 'cancel' && (
                  <div className="bg-amber-500/10 border border-amber-500/20 rounded-md p-3 mt-3">
                    <p className="text-amber-400 text-xs md:text-sm">
                      ℹ️ O agendamento será marcado como cancelado e não poderá ser reagendado posteriormente.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer com botões */}
          <div className="border-t border-[#27272a] pt-3 md:pt-4 px-4 sm:px-6 pb-4 sm:pb-6 flex-shrink-0">
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-2 sm:justify-end">
              <Button
                variant="outline"
                onClick={() => setConfirmDialog({
                  isOpen: false,
                  type: null,
                  appointmentId: '',
                  clientName: '',
                  serviceName: ''
                })}
                className="border-[#27272a] hover:bg-[#27272a] w-full sm:w-auto"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmAction}
                className={`w-full sm:w-auto ${
                  confirmDialog.type === 'cancel'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {confirmDialog.type === 'cancel' ? 'Cancelar Agendamento' : 'Excluir Permanentemente'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Forma de Pagamento */}
      <PaymentMethodModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false)
          setAppointmentToComplete(null)
        }}
        onSelectPayment={(method) => handleCompleteWithPayment({ paymentMethod: method, soldProducts: [] })}
        enableProductSelection
        onComplete={handleCompleteWithPayment}
        appointmentData={appointmentToComplete ? {
          id: (appointmentToComplete as any).id,
          client: appointmentToComplete.client,
          service: appointmentToComplete.service,
          totalPrice: appointmentToComplete.totalPrice || 0,
          time: appointmentToComplete.time
        } : undefined}
        coverageInfo={(appointmentToComplete as any)?.coverageInfo}
        isLoading={isCompletingAppointment}
      />
  </div>
  )
}
