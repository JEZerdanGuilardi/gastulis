import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { localRepo, normalize, type Repo } from './repo'
import { uid } from './seed'
import type { Account, Budget, Category, Data, Operation, Recurring, Settings, ThinkItem, Tx } from './types'

export interface Actions {
  addTx(t: Omit<Tx, 'id' | 'createdAt'>): Tx
  updateTx(t: Tx): void
  deleteTx(id: string): void
  upsertAccount(a: Omit<Account, 'id'> & { id?: string }): void
  deleteAccount(id: string): boolean
  upsertCategory(c: Omit<Category, 'id'> & { id?: string }): void
  deleteCategory(id: string): void
  setBudget(b: Budget): void
  upsertRecurring(r: Omit<Recurring, 'id'> & { id?: string }): void
  deleteRecurring(id: string): void
  markRecurringDone(id: string, month: string): void
  setSettings(s: Partial<Settings>): void
  upsertOperation(o: Omit<Operation, 'id' | 'createdAt'> & { id?: string; createdAt?: number }): Operation
  /** Borra la operación; con `withTxs` también borra sus compras/ventas, si no las deja sueltas */
  deleteOperation(id: string, withTxs: boolean): void
  /** Agrega una compra a la lista Pensándolo (o la registra ya decidida) */
  addThink(t: Omit<ThinkItem, 'id' | 'createdAt'>): ThinkItem
  decideThink(id: string, status: 'bought' | 'skipped', txId?: string): void
  deleteThink(id: string): void
  importData(d: Data): void
  resetAll(): void
}

const Ctx = createContext<{ data: Data; actions: Actions } | null>(null)

export function DataProvider({ children, repo = localRepo }: { children: ReactNode; repo?: Repo }) {
  const [data, setData] = useState<Data>(() => repo.load())
  const first = useRef(true)
  const dataRef = useRef(data)
  dataRef.current = data

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    repo.save(data)
  }, [data, repo])

  // Si se edita en otra pestaña, refrescar
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'gastulis:v1') setData(repo.load())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [repo])

  const upd = useCallback((fn: (d: Data) => Data) => setData((d) => fn(d)), [])

  const actions = useMemo<Actions>(
    () => ({
      addTx(t) {
        const nt: Tx = { ...t, id: uid(), createdAt: Date.now() }
        upd((d) => ({ ...d, txs: [...d.txs, nt] }))
        return nt
      },
      updateTx(t) {
        upd((d) => ({ ...d, txs: d.txs.map((x) => (x.id === t.id ? t : x)) }))
      },
      deleteTx(id) {
        upd((d) => ({ ...d, txs: d.txs.filter((x) => x.id !== id) }))
      },
      upsertAccount(a) {
        upd((d) =>
          a.id
            ? { ...d, accounts: d.accounts.map((x) => (x.id === a.id ? ({ ...a } as Account) : x)) }
            : { ...d, accounts: [...d.accounts, { ...a, id: uid() }] },
        )
      },
      deleteAccount(id) {
        const used = dataRef.current.txs.some((t) => t.accountId === id || t.toAccountId === id)
        upd((d) =>
          used
            ? { ...d, accounts: d.accounts.map((a) => (a.id === id ? { ...a, archived: true } : a)) }
            : { ...d, accounts: d.accounts.filter((a) => a.id !== id), recurring: d.recurring.filter((r) => r.accountId !== id) },
        )
        return !used
      },
      upsertCategory(c) {
        upd((d) =>
          c.id
            ? { ...d, categories: d.categories.map((x) => (x.id === c.id ? ({ ...c } as Category) : x)) }
            : { ...d, categories: [...d.categories, { ...c, id: uid() }] },
        )
      },
      deleteCategory(id) {
        upd((d) => {
          const used = d.txs.some((t) => t.categoryId === id) || d.recurring.some((r) => r.categoryId === id)
          return used
            ? { ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, archived: true } : c)) }
            : { ...d, categories: d.categories.filter((c) => c.id !== id), budgets: d.budgets.filter((b) => b.categoryId !== id) }
        })
      },
      setBudget(b) {
        upd((d) => ({ ...d, budgets: [...d.budgets.filter((x) => x.categoryId !== b.categoryId), ...(b.monthly > 0 ? [b] : [])] }))
      },
      upsertRecurring(r) {
        upd((d) =>
          r.id
            ? { ...d, recurring: d.recurring.map((x) => (x.id === r.id ? ({ ...r } as Recurring) : x)) }
            : { ...d, recurring: [...d.recurring, { ...r, id: uid() }] },
        )
      },
      deleteRecurring(id) {
        upd((d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) }))
      },
      markRecurringDone(id, month) {
        upd((d) => ({ ...d, recurring: d.recurring.map((r) => (r.id === id ? { ...r, lastDone: month } : r)) }))
      },
      setSettings(s) {
        upd((d) => ({ ...d, settings: { ...d.settings, ...s } }))
      },
      upsertOperation(o) {
        const op: Operation = { ...o, id: o.id ?? uid(), createdAt: o.createdAt ?? Date.now() }
        upd((d) => (d.operations.some((x) => x.id === op.id) ? { ...d, operations: d.operations.map((x) => (x.id === op.id ? op : x)) } : { ...d, operations: [...d.operations, op] }))
        return op
      },
      deleteOperation(id, withTxs) {
        upd((d) => ({
          ...d,
          operations: d.operations.filter((o) => o.id !== id),
          txs: withTxs ? d.txs.filter((t) => t.operationId !== id) : d.txs.map((t) => (t.operationId === id ? { ...t, operationId: undefined } : t)),
        }))
      },
      addThink(t) {
        const it: ThinkItem = { ...t, id: uid(), createdAt: Date.now() }
        upd((d) => ({ ...d, thinking: [...d.thinking, it] }))
        return it
      },
      decideThink(id, status, txId) {
        upd((d) => ({ ...d, thinking: d.thinking.map((x) => (x.id === id ? { ...x, status, txId, decidedAt: Date.now() } : x)) }))
      },
      deleteThink(id) {
        upd((d) => ({ ...d, thinking: d.thinking.filter((x) => x.id !== id) }))
      },
      importData(nd) {
        setData(normalize(nd))
      },
      resetAll() {
        localStorage.removeItem('gastulis:v1')
        setData(repo.load())
      },
    }),
    [upd, repo],
  )

  return <Ctx.Provider value={{ data, actions }}>{children}</Ctx.Provider>
}

export function useData() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData fuera de DataProvider')
  return c
}
