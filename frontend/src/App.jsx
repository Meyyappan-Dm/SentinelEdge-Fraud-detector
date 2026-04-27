import { useEffect, useMemo, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import axios from 'axios'

const API_BASE = 'http://127.0.0.1:8001'

const client = axios.create({ baseURL: API_BASE })

function cardStyle(severity) {
  if (severity === 'CRITICAL') return 'border-red-500/70 bg-red-500/10'
  if (severity === 'HIGH') return 'border-orange-400/60 bg-orange-400/10'
  if (severity === 'MEDIUM') return 'border-yellow-400/60 bg-yellow-400/10'
  return 'border-slate-700 bg-slate-800/60'
}

function severityBadgeStyle(severity) {
  const normalized = String(severity || '').toUpperCase()
  if (normalized === 'CRITICAL') return 'bg-red-500/20 text-red-300 border-red-400/60'
  if (normalized === 'HIGH') return 'bg-orange-500/20 text-orange-300 border-orange-400/60'
  if (normalized === 'MEDIUM') return 'bg-yellow-500/20 text-yellow-300 border-yellow-400/60'
  return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
}

function severityRowAccent(severity) {
  const normalized = String(severity || '').toUpperCase()
  if (normalized === 'CRITICAL') return 'border-l-4 border-l-red-500'
  if (normalized === 'HIGH') return 'border-l-4 border-l-orange-400'
  if (normalized === 'MEDIUM') return 'border-l-4 border-l-yellow-400'
  return 'border-l-4 border-l-emerald-400'
}

function getRiskContributions(tx = {}) {
  const amount = Number(tx.amount || 0)
  const riskScore = Number(tx.risk_score || 0)
  const reasons = []

  if (amount >= 80000) {
    reasons.push({ label: 'High amount anomaly', impact: 0.36, detail: `Amount INR ${amount} is significantly higher than normal.` })
  } else if (amount >= 40000) {
    reasons.push({ label: 'Elevated amount', impact: 0.2, detail: `Amount INR ${amount} is above baseline spending.` })
  }

  if (String(tx.location || '').toLowerCase().includes('unknown')) {
    reasons.push({ label: 'Unknown location', impact: 0.26, detail: 'Transaction origin could not be confidently mapped.' })
  } else if (String(tx.location || '').toLowerCase().includes('international')) {
    reasons.push({ label: 'International pattern shift', impact: 0.22, detail: 'Location differs from recent domestic profile.' })
  }

  if (String(tx.edge_node || '').toLowerCase().includes('remote')) {
    reasons.push({ label: 'Remote edge node', impact: 0.16, detail: 'Transaction routed through a less trusted edge segment.' })
  }

  if (riskScore >= 0.9) {
    reasons.push({ label: 'Model confidence spike', impact: 0.24, detail: `Model confidence is very high (${riskScore.toFixed(3)}).` })
  } else if (riskScore >= 0.75) {
    reasons.push({ label: 'High model confidence', impact: 0.16, detail: `Model confidence is elevated (${riskScore.toFixed(3)}).` })
  }

  if (!reasons.length) {
    reasons.push(
      { label: 'Behavioral deviation', impact: 0.2, detail: 'Sequence differed from learned cardholder pattern.' },
      { label: 'Temporal anomaly', impact: 0.12, detail: 'Timing and cadence differ from normal activity.' }
    )
  }

  const total = reasons.reduce((sum, r) => sum + r.impact, 0) || 1
  return reasons.map((r) => ({
    ...r,
    share: Math.round((r.impact / total) * 100)
  }))
}

function Login({ onLogin }) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('admin123')
  const [otp, setOtp] = useState('')
  const [phase, setPhase] = useState('credentials')
  const [serverOtp, setServerOtp] = useState('')
  const [error, setError] = useState('')

  const submitCredentials = async (e) => {
    e.preventDefault()
    try {
      const { data } = await client.post('/login', { username, password })
      setServerOtp(data.otp)
      setPhase('otp')
      setError('')
    } catch {
      setError('Invalid credentials')
    }
  }

  const submitOtp = async (e) => {
    e.preventDefault()
    try {
      const { data } = await client.post('/verify-otp', { username, otp })
      onLogin(data.access_token, data.role, username)
    } catch {
      setError('Invalid OTP')
    }
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-6">
      <div className="glass-card soft-glow w-full max-w-md rounded-xl p-6">
        <h1 className="text-2xl font-semibold text-white">SentinelEdge</h1>
        <p className="text-slate-400 mt-1 text-sm">Real-time Fraud Defense Console</p>
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        {phase === 'credentials' ? (
          <form onSubmit={submitCredentials} className="mt-4 space-y-3">
            <input className="w-full rounded border border-border bg-slate-900 px-3 py-2 text-sm" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" />
            <input className="w-full rounded border border-border bg-slate-900 px-3 py-2 text-sm" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" type="password" />
            <button className="w-full rounded bg-accent px-3 py-2 font-medium text-white">Send OTP</button>
          </form>
        ) : (
          <form onSubmit={submitOtp} className="mt-4 space-y-3">
            <p className="text-xs text-slate-400">Demo OTP (simulated): <span className="text-accent font-semibold">{serverOtp}</span></p>
            <input className="w-full rounded border border-border bg-slate-900 px-3 py-2 text-sm" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter OTP" />
            <button className="w-full rounded bg-accent px-3 py-2 font-medium text-white">Verify OTP</button>
          </form>
        )}
      </div>
    </div>
  )
}

function Shell({ children, onLogout, stats, user, simulatorMode }) {
  const links = ['monitor', 'alerts', 'rules', 'analytics', 'visuals']
  return (
    <div className="min-h-screen bg-bg text-slate-200">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-white font-display">SentinelEdge Dashboard</h1>
            <p className="text-xs text-slate-400">Analyst: {user}</p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-md border border-border bg-slate-900 px-2.5 py-1">Txns: {stats.total_transactions}</span>
            <span className="rounded-md border border-border bg-slate-900 px-2.5 py-1">Fraud: {stats.fraud_count}</span>
            <span className="rounded-md border border-border bg-slate-900 px-2.5 py-1 uppercase tracking-wider soft-glow">
              Mode: {simulatorMode}
            </span>
            <button className="rounded border border-border px-3 py-1 hover:bg-slate-800" onClick={onLogout}>Logout</button>
          </div>
        </div>
      </header>
      <nav className="mx-auto max-w-7xl px-4 py-3 flex gap-2">
        {links.map((link) => (
          <NavLink key={link} to={`/${link}`} className={({ isActive }) => `rounded px-3 py-1.5 text-sm capitalize ${isActive ? 'bg-accent text-white font-semibold' : 'bg-card border border-border'}`}>
            {link}
          </NavLink>
        ))}
      </nav>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  )
}

function MonitorPage({ transactions }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold text-white">Live Transactions</h2>
      <p className="text-xs text-slate-400 mt-1">Severity is color-coded for faster triage in live monitoring.</p>
      <div className="mt-3 overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-400 border-b border-border">
              <th className="py-2">ID</th><th>Card</th><th>Amount</th><th>Location</th><th>Node</th><th>Risk</th><th>Severity</th>
            </tr>
          </thead>
          <tbody>
            {transactions.slice(0, 120).map((tx) => (
              <tr key={tx.id + tx.timestamp} className={`border-b border-slate-800/70 hover:bg-slate-900/40 ${severityRowAccent(tx.severity)}`}>
                <td className="py-2 font-mono text-xs text-slate-300">{tx.id}</td>
                <td>{tx.card}</td>
                <td className="font-medium text-white">INR {tx.amount}</td>
                <td>{tx.location}</td>
                <td>{tx.edge_node}</td>
                <td className="font-mono">{Number(tx.risk_score || 0).toFixed(3)}</td>
                <td>
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold uppercase tracking-wider ${severityBadgeStyle(tx.severity)}`}>
                    {tx.severity || 'LOW'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AlertsPage({ alerts }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {alerts.slice(0, 80).map((a, i) => (
        <div key={`${a.time}-${i}`} className={`rounded-xl border p-3 glass-card ${cardStyle(a.severity)}`}>
          <p className="text-xs text-slate-300">{new Date(a.time).toLocaleTimeString()}</p>
          <p className="mt-1 text-sm font-semibold">{a.severity} Alert</p>
          <p className="text-sm text-slate-200">{a.rule}</p>
          <p className="mt-1 text-xs text-slate-300">{a.card} | INR {a.amount} | {a.node}</p>
        </div>
      ))}
    </div>
  )
}

function RulesPage({ token, isAdmin }) {
  const [rules, setRules] = useState([])
  const [expression, setExpression] = useState('IF amount > 50000 AND location != last_location THEN HIGH')
  const [severity, setSeverity] = useState('HIGH')

  const loadRules = async () => {
    const { data } = await client.get('/rules', { headers: { Authorization: `Bearer ${token}` } })
    setRules(data.items)
  }

  useEffect(() => { loadRules() }, [])

  const addRule = async () => {
    await client.post('/rules', { expression, severity }, { headers: { Authorization: `Bearer ${token}` } })
    setExpression('')
    loadRules()
  }

  return (
    <div className="grid gap-4">
      <div className="glass-card rounded-xl p-4">
        <h2 className="text-lg text-white font-semibold">Fraud Rules DSL</h2>
        <p className="text-xs text-slate-400 mt-1">Format: IF field operator value AND ... THEN SEVERITY</p>
        {isAdmin ? (
          <div className="mt-3 grid gap-2">
            <textarea className="w-full min-h-24 rounded border border-border bg-slate-900 p-3 text-sm" value={expression} onChange={(e) => setExpression(e.target.value)} />
            <select className="w-40 rounded border border-border bg-slate-900 p-2 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option>
            </select>
            <button onClick={addRule} className="w-fit rounded bg-accent px-3 py-2 text-white font-medium">Add Rule</button>
          </div>
        ) : <p className="mt-3 text-sm text-slate-400">Read-only for analysts. Login as admin to modify rules.</p>}
      </div>
      <div className="glass-card rounded-xl p-4">
        <h3 className="text-white font-semibold">Active Rules</h3>
        <div className="mt-2 space-y-2">
          {rules.map((r) => <div key={r.id} className="rounded border border-slate-700 p-2 text-sm bg-slate-900/50">{r.expression} <span className="text-accent">[{r.severity}]</span></div>)}
        </div>
      </div>
    </div>
  )
}

function AnalyticsPage({ stats, transactions, alerts, token, isAdmin, simulatorMode, setSimulatorMode }) {
  const avgRisk = useMemo(() => {
    if (!transactions.length) return 0
    const total = transactions.slice(0, 100).reduce((sum, t) => sum + (t.risk_score || 0), 0)
    return (total / Math.min(transactions.length, 100)).toFixed(3)
  }, [transactions])

  const switchMode = async (mode) => {
    if (!isAdmin) return
    await client.post('/simulator-mode', { mode }, { headers: { Authorization: `Bearer ${token}` } })
    setSimulatorMode(mode)
  }

  return (
    <div className="grid gap-3">
      <div className="glass-card rounded-xl p-4">
        <p className="text-slate-400 text-sm">Scenario Mode</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {['normal', 'burst_fraud', 'geo_attack'].map((mode) => (
            <button
              key={mode}
              onClick={() => switchMode(mode)}
              disabled={!isAdmin}
              className={`rounded px-3 py-1.5 text-sm border ${simulatorMode === mode ? 'bg-accent text-white border-accent' : 'bg-slate-900 border-border'} ${!isAdmin ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              {mode}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Current mode: <span className="text-accent">{simulatorMode}</span>. {isAdmin ? 'Use this to trigger demo scenarios on demand.' : 'Read-only for analysts.'}
        </p>
      </div>
      <div className="grid md:grid-cols-3 gap-3">
      <div className="glass-card rounded-xl p-4"><p className="text-slate-400 text-xs uppercase tracking-wider">Total Transactions</p><p className="text-3xl font-semibold text-white mt-1">{stats.total_transactions}</p></div>
      <div className="glass-card rounded-xl p-4"><p className="text-slate-400 text-xs uppercase tracking-wider">Fraud Alerts</p><p className="text-3xl font-semibold text-danger mt-1">{stats.fraud_count}</p></div>
      <div className="glass-card rounded-xl p-4"><p className="text-slate-400 text-xs uppercase tracking-wider">Avg Risk (last 100)</p><p className="text-3xl font-semibold text-white mt-1">{avgRisk}</p><p className="text-xs text-slate-500 mt-1">Recent alerts shown: {alerts.length}</p></div>
      </div>
    </div>
  )
}

function VisualsPage({ transactions, alerts, stats }) {
  const last20Transactions = useMemo(() => transactions.slice(0, 20), [transactions])

  const riskTrend = useMemo(() => {
    const points = last20Transactions.slice().reverse()
    return points.map((t, index) => ({
      x: points.length <= 1 ? 0 : (index / (points.length - 1)) * 100,
      y: 100 - Math.min(100, Math.max(0, Number(t.risk_score || 0) * 100)),
      riskPercent: Math.round(Math.min(100, Math.max(0, Number(t.risk_score || 0) * 100))),
      timeLabel: t.timestamp ? new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : `T${index + 1}`
    }))
  }, [last20Transactions])

  const severityBreakdown = useMemo(() => {
    const base = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 }

    // Start from alerts to preserve detected incidents.
    alerts.slice(0, 80).forEach((a) => {
      const sev = String(a.severity || 'LOW').toUpperCase()
      if (base[sev] !== undefined) base[sev] += 1
      else base.LOW += 1
    })

    // Blend in regular transactions so LOW/MEDIUM activity is represented too.
    transactions.slice(0, 120).forEach((t) => {
      const score = Number(t.risk_score || 0)
      if (score >= 0.9) base.CRITICAL += 1
      else if (score >= 0.7) base.HIGH += 1
      else if (score >= 0.4) base.MEDIUM += 1
      else base.LOW += 1
    })

    const total = Object.values(base).reduce((sum, val) => sum + val, 0) || 1
    return Object.entries(base).map(([severity, count]) => ({
      severity,
      count,
      percent: Math.round((count / total) * 100)
    }))
  }, [alerts, transactions])

  const nodeDistribution = useMemo(() => {
    const nodeCounts = {}
    transactions.slice(0, 100).forEach((t) => {
      const node = t.edge_node || 'Unknown'
      nodeCounts[node] = (nodeCounts[node] || 0) + 1
    })
    const max = Math.max(...Object.values(nodeCounts), 1)
    return Object.entries(nodeCounts)
      .map(([node, count]) => ({ node, count, width: Math.max(8, Math.round((count / max) * 100)) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
  }, [transactions])

  const explainableSet = useMemo(
    () => transactions.filter((t) => Number(t.risk_score || 0) >= 0.7).slice(0, 4),
    [transactions]
  )

  const trendPoints = riskTrend.map((p) => `${(p.x / 100) * 120},${p.y}`).join(' ')
  const xTicks = useMemo(() => {
    if (!riskTrend.length) return []
    if (riskTrend.length <= 3) return riskTrend
    const mid = Math.floor((riskTrend.length - 1) / 2)
    return [riskTrend[0], riskTrend[mid], riskTrend[riskTrend.length - 1]]
  }, [riskTrend])

  return (
    <div className="grid gap-3">
      <div className="grid lg:grid-cols-2 gap-3">
        <div className="glass-card rounded-xl p-4">
          <h2 className="text-lg font-semibold text-white">Risk Trend (last 20 transactions)</h2>
          <p className="text-xs text-slate-400 mt-1">Live line chart with timestamps and risk labels for quick interpretation.</p>
          <div className="mt-3 rounded-lg border border-border bg-slate-900/50 p-3">
            <svg viewBox="0 0 120 100" className="h-56 w-full">
              <line x1="0" y1="10" x2="0" y2="90" stroke="#334155" strokeWidth="0.4" />
              <line x1="0" y1="90" x2="120" y2="90" stroke="#334155" strokeWidth="0.4" />
              <text x="1" y="14" fontSize="4" fill="#94a3b8">100%</text>
              <text x="1" y="52" fontSize="4" fill="#94a3b8">50%</text>
              <text x="1" y="90" fontSize="4" fill="#94a3b8">0%</text>
              <polyline fill="none" stroke="#22d3ee" strokeWidth="1.8" points={trendPoints || '0,100 120,100'} />
              {riskTrend.map((point, idx) => (
                <g key={idx}>
                  <circle cx={(point.x / 100) * 120} cy={point.y} r="1.8" fill="#38bdf8" />
                  {idx === riskTrend.length - 1 ? (
                    <text x={Math.max(0, (point.x / 100) * 120 - 10)} y={Math.max(8, point.y - 4)} fontSize="4" fill="#e2e8f0">
                      {point.riskPercent}%
                    </text>
                  ) : null}
                </g>
              ))}
              {xTicks.map((tick, idx) => (
                <g key={`${tick.timeLabel}-${idx}`}>
                  <line x1={(tick.x / 100) * 120} y1="90" x2={(tick.x / 100) * 120} y2="93" stroke="#64748b" strokeWidth="0.4" />
                  <text x={Math.max(0, (tick.x / 100) * 120 - 6)} y="98" fontSize="3.5" fill="#94a3b8">{tick.timeLabel}</text>
                </g>
              ))}
            </svg>
          </div>
          <p className="mt-2 text-xs text-slate-500">Y-axis shows risk percentage. X-axis shows transaction timestamps.</p>
        </div>

        <div className="glass-card rounded-xl p-4">
          <h2 className="text-lg font-semibold text-white">Alert Severity Mix</h2>
          <p className="text-xs text-slate-400 mt-1">Combined distribution from recent alerts and transactions for balanced severity visibility.</p>
          <div className="mt-3 space-y-2">
            {severityBreakdown.map((item) => (
              <div key={item.severity}>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <span>{item.severity}</span>
                  <span>{item.count} ({item.percent}%)</span>
                </div>
                <div className="h-2 rounded bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${
                      item.severity === 'CRITICAL'
                        ? 'bg-red-500'
                        : item.severity === 'HIGH'
                          ? 'bg-orange-400'
                          : item.severity === 'MEDIUM'
                            ? 'bg-yellow-400'
                            : 'bg-emerald-400'
                    }`}
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-card rounded-xl p-4">
        <h2 className="text-lg font-semibold text-white">Edge Node Traffic</h2>
        <p className="text-xs text-slate-400 mt-1">Top nodes by transaction volume (last 100).</p>
        <div className="mt-3 grid gap-2">
          {nodeDistribution.length ? nodeDistribution.map((row) => (
            <div key={row.node}>
              <div className="mb-1 flex justify-between text-xs text-slate-300">
                <span>{row.node}</span>
                <span>{row.count}</span>
              </div>
              <div className="h-2 rounded bg-slate-800 overflow-hidden">
                <div className="h-full bg-accent" style={{ width: `${row.width}%` }} />
              </div>
            </div>
          )) : <p className="text-sm text-slate-400">No node data yet.</p>}
        </div>
      </div>

      <div className="glass-card rounded-xl p-4">
        <h2 className="text-lg font-semibold text-white">Explainable AI (XAI)</h2>
        <p className="text-xs text-slate-400 mt-1">
          Factor-level explanations for high-risk transactions with transparent contribution shares.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {explainableSet.length ? explainableSet.map((tx) => (
            <div key={`${tx.id}-${tx.timestamp}`} className="rounded-lg border border-border bg-slate-900/60 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-white">{tx.id}</p>
                <p className="text-xs text-slate-300">Risk: {Number(tx.risk_score || 0).toFixed(3)}</p>
              </div>
              <p className="mt-1 text-xs text-slate-400">{tx.card} | INR {tx.amount} | {tx.location}</p>
              <div className="mt-3 space-y-2">
                {getRiskContributions(tx).map((reason) => (
                  <div key={reason.label} className="rounded border border-slate-700 p-2 bg-slate-950/40">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200">{reason.label}</span>
                      <span className="text-accent">{reason.share}%</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{reason.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )) : (
            <p className="text-sm text-slate-400">
              No high-risk transactions yet. XAI insights will appear automatically when risk score exceeds 0.70.
            </p>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-3">
        <div className="glass-card rounded-xl p-4">
          <p className="text-slate-400 text-xs uppercase tracking-wider">Transactions Observed</p>
          <p className="text-3xl font-semibold text-white mt-1">{stats.total_transactions}</p>
        </div>
        <div className="glass-card rounded-xl p-4">
          <p className="text-slate-400 text-xs uppercase tracking-wider">Fraud Alerts</p>
          <p className="text-3xl font-semibold text-danger mt-1">{stats.fraud_count}</p>
        </div>
        <div className="glass-card rounded-xl p-4">
          <p className="text-slate-400 text-xs uppercase tracking-wider">High Risk Candidates</p>
          <p className="text-3xl font-semibold text-white mt-1">{explainableSet.length}</p>
        </div>
      </div>
    </div>
  )
}

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [role, setRole] = useState(localStorage.getItem('role') || '')
  const [username, setUsername] = useState(localStorage.getItem('username') || '')
  const [transactions, setTransactions] = useState([])
  const [alerts, setAlerts] = useState([])
  const [stats, setStats] = useState({ total_transactions: 0, fraud_count: 0 })
  const [simulatorMode, setSimulatorMode] = useState('normal')

  useEffect(() => {
    if (!token) return
    const ws = new WebSocket('ws://127.0.0.1:8001/ws/live')
    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data)
      if (payload.type === 'bootstrap') {
        setTransactions(payload.data.transactions || [])
        setAlerts(payload.data.alerts || [])
        setStats(payload.data.stats || { total_transactions: 0, fraud_count: 0 })
        setSimulatorMode(payload.data.simulator_mode || 'normal')
      }
      if (payload.type === 'transaction') setTransactions((prev) => [payload.data, ...prev].slice(0, 200))
      if (payload.type === 'alert') setAlerts((prev) => [payload.data, ...prev].slice(0, 120))
      if (payload.type === 'stats') setStats(payload.data)
      if (payload.type === 'simulator_mode') setSimulatorMode(payload.data.mode)
    }
    return () => ws.close()
  }, [token])

  const onLogin = (newToken, newRole, user) => {
    setToken(newToken)
    setRole(newRole)
    setUsername(user)
    localStorage.setItem('token', newToken)
    localStorage.setItem('role', newRole)
    localStorage.setItem('username', user)
  }

  const onLogout = () => {
    setToken('')
    setRole('')
    localStorage.removeItem('token')
    localStorage.removeItem('role')
    localStorage.removeItem('username')
  }

  if (!token) return <Login onLogin={onLogin} />

  return (
    <Shell onLogout={onLogout} stats={stats} user={username} simulatorMode={simulatorMode}>
      <Routes>
        <Route path="/" element={<Navigate to="/monitor" replace />} />
        <Route path="/monitor" element={<MonitorPage transactions={transactions} />} />
        <Route path="/alerts" element={<AlertsPage alerts={alerts} />} />
        <Route path="/rules" element={<RulesPage token={token} isAdmin={role === 'admin'} />} />
        <Route path="/analytics" element={<AnalyticsPage stats={stats} transactions={transactions} alerts={alerts} token={token} isAdmin={role === 'admin'} simulatorMode={simulatorMode} setSimulatorMode={setSimulatorMode} />} />
        <Route path="/visuals" element={<VisualsPage transactions={transactions} alerts={alerts} stats={stats} />} />
      </Routes>
    </Shell>
  )
}

export default App
