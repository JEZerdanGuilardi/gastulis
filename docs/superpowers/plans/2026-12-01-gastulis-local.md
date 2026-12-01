# Gastulis (versión local de prueba) — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App completa de finanzas personales corriendo en local (datos en el navegador) para que el dueño la pruebe antes de conectar Supabase y publicar.

**Architecture:** SPA Vite + React + TS. Toda la lógica de dinero (saldos, PPP, ganancias, presupuestos, recurrentes, series) en funciones puras en `src/lib/calc.ts` con tests. Los datos viven en un único objeto `Data` persistido por un `Repo` (hoy `localStorage`; mañana Supabase, misma interfaz). La UI lee con un hook `useData()`.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Recharts, lucide-react, vite-plugin-pwa, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-gastulis-design.md`

## Global Constraints

- Todo el texto en español (Argentina). Formato `$ 1.234.567,89` (ARS) y `US$ 1.234,00` (USD) vía `Intl.NumberFormat('es-AR')`; fechas `dd/mm/aaaa`.
- Montos se guardan siempre positivos; el `type` define el signo.
- Saldos, tenencia USD, PPP y ganancias se **calculan**, nunca se guardan.
- Sin cripto, sin multiusuario, sin modo offline-sync (fuera de alcance).
- Mobile-first: barra inferior en < 768px, lateral en escritorio; botón "+ Cargar" siempre visible.

## Review Focus

1. Vender más USD de los que hay → el formulario lo bloquea con mensaje; `usdPosition` nunca deja tenencia negativa sin marcarla.
2. Editar o borrar una compra vieja → PPP y ganancias de ventas posteriores se recalculan (orden cronológico por `date`, desempate por `createdAt`).
3. Montos escritos a la argentina (`1.234,5`, `1234.5`, `1,5`) → `parseAmount` los interpreta bien.
4. DolarApi caído o sin internet → se usa la última cotización cacheada y se puede cargar a mano.
5. `localStorage` vacío/corrupto → arranca con datos semilla sin romper; exportar/importar JSON como respaldo.

---

### Task 1: Proyecto base

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/index.css`, `.gitignore`

- [ ] `git init`; crear app Vite React-TS; instalar `recharts lucide-react` y dev `tailwindcss @tailwindcss/vite vite-plugin-pwa vitest`.
- [ ] Configurar Tailwind v4 y PWA (nombre "Gastulis", `display: standalone`, theme oscuro).
- [ ] `npm run build` → sin errores. Commit.

### Task 2: Tipos, formato y parseo

**Files:** Create `src/lib/types.ts`, `src/lib/format.ts`; Test `src/lib/format.test.ts`

**Produces:**
- `type Currency = 'ARS'|'USD'`; `type TxType = 'income'|'expense'|'transfer'|'fx_buy'|'fx_sell'`; `type FxKind = 'oficial'|'blue'|'mep'|'ccl'|'tarjeta'|'otro'`
- `Account {id,name,currency,kind:'cash'|'bank'|'wallet'|'other',isReserve,goalAmount?,goalDate?,initialBalance,initialRate?,archived,color}`
- `Category {id,name,type:'income'|'expense',color,icon,archived}`
- `Tx {id,date:'YYYY-MM-DD',type,accountId,amount,toAccountId?,toAmount?,rate?,fxKind?,place?,fee?,categoryId?,note?,recurringId?,createdAt:number}`
- `Recurring {id,type:'income'|'expense',accountId,categoryId,amount,dayOfMonth,note,active,lastDone?:'YYYY-MM'}`
- `Budget {categoryId,monthly}`; `Settings {valuation:'mep'|'blue'|'oficial'}`
- `Data {accounts,categories,txs,recurring,budgets,settings,version:1}`
- `fmtMoney(n:number,c:Currency):string`, `fmtDate(iso:string):string`, `parseAmount(s:string):number|null`

- [ ] Tests: `fmtMoney(1234567.891,'ARS')==='$ 1.234.567,89'`; `fmtMoney(1234,'USD')==='US$ 1.234,00'`; `parseAmount('1.234,5')===1234.5`; `parseAmount('1234.5')===1234.5`; `parseAmount('1,5')===1.5`; `parseAmount('abc')===null`; `fmtDate('2026-12-01')==='01/12/2026'`.
- [ ] Correr → falla. Implementar. Correr → pasa. Commit.

### Task 3: Cálculos de dinero

**Files:** Create `src/lib/calc.ts`; Test `src/lib/calc.test.ts`

**Produces:**
- `balances(d:Data):Record<string,number>`
- `usdPosition(d:Data):{holding:number; avgCost:number; realized:number; invested:number; sales:Record<string,{profit:number;avgCostAtSale:number}>}`
- `monthTotals(d:Data, month:'YYYY-MM'):{income:number; expense:number}` (solo ARS + USD convertido por `tx.rate` si existe)
- `byCategory(d:Data, from:string, to:string):{categoryId:string; total:number}[]` (egresos ARS, desc)
- `budgetStatus(d:Data, month:string):{categoryId:string; budget:number; spent:number; pct:number}[]`
- `dueRecurring(d:Data, today:string):Recurring[]`
- `netWorthSeries(d:Data, rateAt:(date:string)=>number, months:number):{month:string; ars:number; usd:number}[]`

Reglas de saldo por tipo: income `+amount` en account; expense `−amount`; transfer `−amount` en account, `+(toAmount??amount)` en toAccount; fx_buy: ARS account `−(amount+fee)`, USD toAccount `+toAmount`; fx_sell: USD account `−amount`, ARS toAccount `+toAmount` (toAmount ya neto de fee).

PPP (recorrer txs ordenadas por `date`, luego `createdAt`; arrancar con cada cuenta USD no archivada: holding += initialBalance, costo += initialBalance·(initialRate??0)):
```
fx_buy:  cost += amount + fee; holding += toAmount
income en cuenta USD: cost += amount·(rate??avg); holding += amount
expense en cuenta USD: cost -= amount·avg; holding -= amount
fx_sell: profit = toAmount − amount·avg; realized += profit; cost -= amount·avg; holding -= amount
transfer USD→USD: sin cambios
avg = holding>0 ? cost/holding : 0
```

- [ ] Tests (datos armados a mano):
  - compra 100 USD a 1000 + fee 0 y 100 a 1200 → `holding 200`, `avgCost 1100`.
  - luego venta 50 a 1300 (toAmount 65000) → `profit 10000`, `realized 10000`, `holding 150`, `avgCost 1100`.
  - fee 2000 en compra de 100 a 1000 → `avgCost 1020`; saldo ARS baja 102000.
  - editar fecha de una compra para que quede después de la venta cambia `avgCostAtSale`.
  - `balances`: income 1000, expense 300, transfer 200 a otra cuenta → 500 y 200.
  - `budgetStatus`: budget 1000, gastos 1500 → `pct 150`.
  - `dueRecurring`: día 5, lastDone mes anterior, hoy día 6 → aparece; hoy día 4 → no.
- [ ] Correr → falla. Implementar. Correr → pasa. Commit.

### Task 4: Repositorio de datos y cotizaciones

**Files:** Create `src/lib/repo.ts`, `src/lib/seed.ts`, `src/lib/store.tsx`, `src/lib/rates.ts`, `src/lib/exportData.ts`; Test `src/lib/repo.test.ts`

**Produces:**
- `interface Repo { load():Data; save(d:Data):void }`; `localRepo` (clave `gastulis:v1`, si JSON inválido → `seedData()`).
- `seedData():Data` — cuentas Efectivo ARS, Banco ARS, Dólares (USD efectivo); categorías iniciales del spec; settings `{valuation:'mep'}`.
- `DataProvider`, `useData():{data:Data; actions}` con `actions.addTx/updateTx/deleteTx/upsertAccount/deleteAccount/upsertCategory/setBudget/upsertRecurring/markRecurringDone/setSettings/importData`.
- `useRates():{rates:Record<FxKind,{compra:number;venta:number}>|null; updated:string|null; loading:boolean}` — `https://dolarapi.com/v1/dolares`, cache en `localStorage` `gastulis:rates`.
- `fetchHistory(casa:'blue'|'oficial'|'mep'):Promise<{fecha:string;venta:number}[]>` — `https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}` (mep → `bolsa`), cache por día.
- `exportCSV(d:Data):string`, `exportJSON(d:Data):string`.

- [ ] Tests: `localRepo.load()` con storage corrupto devuelve seed; save→load ida y vuelta igual; `exportCSV` primera fila = `Fecha;Tipo;Cuenta;Monto;Moneda;Categoría;Lugar;Precio;Nota`.
- [ ] Implementar, pasar tests, commit.

### Task 5: Pantallas

**Files:** Create `src/App.tsx`, `src/components/{Nav,AddSheet,TxList,Card,Modal}.tsx`, `src/pages/{Home,Movements,Dollars,Reserves,Reports,Settings}.tsx`

- [ ] `App`: navegación por estado (Inicio · Movimientos · Dólares · Reservas · Informes · Ajustes), barra inferior móvil (4 + "Más"), lateral escritorio, FAB "+".
- [ ] `AddSheet`: pestañas Gasto/Ingreso/Transferencia/Comprar USD/Vender USD; recuerda última cuenta; en compra: cantidad USD, precio, tipo, lugar, comisión, cuenta ARS origen, cuenta USD destino, total calculado; en venta: bloquea si cantidad > tenencia de la cuenta. Sirve también para editar.
- [ ] `Home`: patrimonio ARS/USD (valuación según settings), cotizaciones, tarjetas Disponible/Reservas/Dólares, recurrentes pendientes (confirmar = crea tx + `markRecurringDone`), alertas de presupuesto ≥ 100%, gráfico `netWorthSeries` 12 meses, últimos 8 movimientos.
- [ ] `Movements`: buscador, filtros tipo/cuenta/categoría/fechas, agrupado por día, totales, editar/borrar (confirmación), exportar CSV.
- [ ] `Dollars`: tenencia, PPP, valuación hoy, no realizada, realizada; historial con ganancia por venta; resumen por lugar; gráfico histórico vs compras.
- [ ] `Reserves`: cuentas reserva, meta, barra de avance, apartar/retirar (abre AddSheet en Transferencia).
- [ ] `Reports`: torta por categoría (mes/rango), barras ingresos vs egresos 12 meses, presupuesto vs real.
- [ ] `Settings`: CRUD cuentas, categorías, presupuestos, recurrentes; valuación; exportar/importar JSON; aviso "modo local".
- [ ] `npm run build` y `npx vitest run` → OK. Commit.

### Task 6: Verificación en navegador

- [ ] `.claude/launch.json` con `npm run dev` puerto 5173; abrir en vista móvil y escritorio.
- [ ] Cargar: gasto, ingreso, compra USD, venta USD, transferencia a reserva; confirmar saldos, PPP y ganancia a mano.
- [ ] Sin errores en consola. Commit.
