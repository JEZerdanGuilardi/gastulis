import {
  Briefcase,
  Car,
  Circle,
  Gift,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  PartyPopper,
  Percent,
  PlusCircle,
  Shirt,
  ShoppingCart,
  Store,
  Tv,
  Utensils,
  Zap,
  Plane,
  PawPrint,
  Baby,
  Dumbbell,
  Fuel,
  Smartphone,
  Wrench,
  Coffee,
  Landmark,
  PiggyBank,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-cart': ShoppingCart,
  home: Home,
  zap: Zap,
  car: Car,
  'heart-pulse': HeartPulse,
  'party-popper': PartyPopper,
  shirt: Shirt,
  'graduation-cap': GraduationCap,
  tv: Tv,
  gift: Gift,
  circle: Circle,
  briefcase: Briefcase,
  store: Store,
  hammer: Hammer,
  percent: Percent,
  'plus-circle': PlusCircle,
  plane: Plane,
  paw: PawPrint,
  baby: Baby,
  dumbbell: Dumbbell,
  fuel: Fuel,
  phone: Smartphone,
  wrench: Wrench,
  coffee: Coffee,
  bank: Landmark,
  piggy: PiggyBank,
  wallet: Wallet,
}

export function CatIcon({ name, color, size = 18 }: { name?: string; color?: string; size?: number }) {
  const I = (name && ICONS[name]) || Circle
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-xl p-2" style={{ background: (color ?? '#64748b') + '22', color: color ?? '#94a3b8' }}>
      <I size={size} />
    </span>
  )
}

export const PALETTE = ['#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#ec4899', '#f43f5e', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#64748b']
