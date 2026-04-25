import React, { useState, useEffect } from 'react';
import { BrainCircuit, Activity, Cpu, Lightbulb, MapPin, CalendarDays, Clock } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts';

// ─── Helpers ────────────────────────────────────────────────────────────────
const SEASON_INFO  = { 1: { label: 'Spring 🌸', color: '#a8e6cf' }, 2: { label: 'Summer ☀️', color: '#ffd93d' }, 3: { label: 'Fall 🍂', color: '#f4a261' }, 4: { label: 'Winter ❄️', color: '#a0c4ff' } };
const WEATHER_INFO = { 1: { label: 'Clear ☀️', color: '#ffd93d' }, 2: { label: 'Misty 🌫️', color: '#adb5bd' }, 3: { label: 'Light Rain 🌧️', color: '#74c0fc' }, 4: { label: 'Severe ⛈️', color: '#e03131' } };
const MONTH_NAMES  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const pad   = (n) => String(n).padStart(2, '0');
const fmtHr = (h) => `${pad(h)}:00`;

// ─── Component ───────────────────────────────────────────────────────────────
const MLPredictor = () => {
  const now = new Date();

  // Separate date + hour controls for clarity
  const [selYear,  setSelYear]  = useState(now.getFullYear());
  const [selMonth, setSelMonth] = useState(now.getMonth() + 1); // 1-indexed
  const [selDay,   setSelDay]   = useState(now.getDate());
  const [selHour,  setSelHour]  = useState(now.getHours());

  const [demandResult, setDemandResult] = useState(null);
  const [userResult,   setUserResult]   = useState(null);
  const [hourlyCurve,  setHourlyCurve]  = useState([]);
  const [loading,      setLoading]      = useState(false);
  const [fetchingCtx,  setFetchingCtx]  = useState(false);

  const [derived, setDerived] = useState({
    hr: now.getHours(), season: 1, workingday: 1, holiday: 0,
    temp_c: 20.0, weathersit: 1, location: 'Washington D.C.',
    source: 'D.C. Historical Climatology (Estimated)', is_live: false
  });

  // Build ISO string from parts
  const isoDate = `${selYear}-${pad(selMonth)}-${pad(selDay)}T${pad(selHour)}:00`;

  // Days in selected month
  const daysInMonth = new Date(selYear, selMonth, 0).getDate();

  // If day overflows new month, clamp it
  useEffect(() => {
    if (selDay > daysInMonth) setSelDay(daysInMonth);
  }, [selMonth, selYear]);

  // Fetch context whenever date/hour changes
  useEffect(() => {
    const fetchContext = async () => {
      setFetchingCtx(true);
      try {
        const res  = await fetch(`http://localhost:8000/api/weather/context?date_str=${isoDate}`);
        const data = await res.json();
        setDerived(data);
      } catch (err) {
        console.error('Context Fetch Error:', err);
      }
      setFetchingCtx(false);
    };
    fetchContext();
  }, [isoDate]);

  // Quick-jump helpers
  const jumpTo = (type) => {
    const t = new Date();
    if (type === 'tomorrow') t.setDate(t.getDate() + 1);
    if (type === 'weekend')  { const d = t.getDay(); t.setDate(t.getDate() + (d === 0 ? 6 : 6 - d)); }
    setSelYear(t.getFullYear()); setSelMonth(t.getMonth() + 1); setSelDay(t.getDate());
    if (type === 'today') setSelHour(t.getHours());
  };

  // Run prediction
  const handleSubmit = async () => {
    setLoading(true);
    try {
      const [dR, uR, bR] = await Promise.all([
        fetch('http://localhost:8000/predict/demand', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hr: derived.hr, season: derived.season, weathersit: derived.weathersit, temp_c: derived.temp_c, workingday: derived.workingday })
        }),
        fetch('http://localhost:8000/predict/usertype', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hr: derived.hr, season: derived.season, weathersit: derived.weathersit, holiday: derived.holiday })
        }),
        fetch('http://localhost:8000/predict/batch/hours', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ season: derived.season, weathersit: derived.weathersit, temp_c: derived.temp_c, workingday: derived.workingday })
        })
      ]);
      const dD = await dR.json(); const uD = await uR.json(); const bD = await bR.json();
      setDemandResult(dD.predicted_demand);
      setUserResult(uD.dominant_user_type);
      setHourlyCurve(bD.hourly_curve);
    } catch {
      alert('Backend unreachable. Make sure uvicorn is running on port 8000.');
    }
    setLoading(false);
  };

  const seasonInfo  = SEASON_INFO[derived.season]  || SEASON_INFO[1];
  const weatherInfo = WEATHER_INFO[derived.weathersit] || WEATHER_INFO[1];

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="neo-card card-wide animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '15px' }}>
        <div style={{ display: 'flex', gap: '20px' }}>
          <div className="neo-icon-well"><BrainCircuit color="var(--accent-primary)" size={32} /></div>
          <div>
            <h2 className="font-display" style={{ fontSize: '1.8rem', marginBottom: '6px' }}>AI Usage Predictor</h2>
            <p style={{ fontSize: '1rem', color: 'var(--text-muted)', maxWidth: '680px' }}>
              Pick a date &amp; hour — the system estimates Washington D.C. climate conditions for that day and runs the ML model instantly.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="neo-inset-well" style={{ padding: '10px 18px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MapPin size={14} color="var(--accent-secondary)" />
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)' }}>Washington D.C., USA</span>
          </div>
          {/* Live vs Estimated badge */}
          <div style={{
            padding: '8px 14px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '7px',
            background: derived.is_live ? 'rgba(47,158,68,0.12)' : 'rgba(255,146,43,0.12)',
            border: `1px solid ${derived.is_live ? 'rgba(47,158,68,0.4)' : 'rgba(255,146,43,0.4)'}`,
          }}>
            <div style={{
              width: '8px', height: '8px', borderRadius: '50%',
              background: derived.is_live ? '#2f9e44' : '#f08c00',
              boxShadow: derived.is_live ? '0 0 6px #2f9e44' : '0 0 6px #f08c00',
            }} />
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: derived.is_live ? '#2f9e44' : '#f08c00' }}>
              {fetchingCtx ? 'Fetching…' : derived.is_live ? 'Live Weather' : 'Estimated'}
            </span>
          </div>
        </div>
      </div>

      {/* ── Main Two-Column Layout ── */}
      <div style={{ display: 'flex', gap: '40px', flexWrap: 'wrap' }}>

        {/* LEFT: Controls */}
        <div style={{ flex: 1.3, display: 'flex', flexDirection: 'column', gap: '22px', minWidth: '300px' }}>

          {/* Quick Jump */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <CalendarDays size={16} color="var(--text-muted)" />
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Quick Jump:</span>
            {['today','tomorrow','weekend'].map(t => (
              <button key={t} onClick={() => jumpTo(t)} className="neo-btn" style={{ padding: '7px 14px', fontSize: '0.82rem', textTransform: 'capitalize' }}>{t}</button>
            ))}
          </div>

          {/* Date Picker Row */}
          <div className="neo-card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '1.5px' }}>
              📅 Select Date
            </span>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 2fr', gap: '12px' }}>
              {/* Month */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Month</label>
                <select
                  className="neo-input"
                  style={{ fontSize: '0.95rem', padding: '12px 10px', cursor: 'pointer' }}
                  value={selMonth}
                  onChange={e => setSelMonth(Number(e.target.value))}
                >
                  {MONTH_NAMES.map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
                </select>
              </div>

              {/* Day */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Day</label>
                <select
                  className="neo-input"
                  style={{ fontSize: '0.95rem', padding: '12px 10px', cursor: 'pointer' }}
                  value={selDay}
                  onChange={e => setSelDay(Number(e.target.value))}
                >
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Year */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Year</label>
                <select
                  className="neo-input"
                  style={{ fontSize: '0.95rem', padding: '12px 10px', cursor: 'pointer' }}
                  value={selYear}
                  onChange={e => setSelYear(Number(e.target.value))}
                >
                  {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            </div>

            {/* Hour Slider */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <Clock size={13} /> Hour of Day
                </label>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-primary)', fontFamily: 'monospace' }}>
                  {fmtHr(selHour)}
                </span>
              </div>
              <input
                type="range" min={0} max={23} step={1}
                value={selHour}
                onChange={e => setSelHour(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-primary)', cursor: 'pointer', height: '6px' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span>
              </div>
            </div>

            {/* Selected summary pill */}
            <div className="neo-inset-well" style={{ padding: '12px 16px', borderRadius: '10px', textAlign: 'center' }}>
              <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.5px' }}>
                📆 {MONTH_NAMES[selMonth - 1]} {selDay}, {selYear} &nbsp;·&nbsp; 🕐 {fmtHr(selHour)}
              </span>
            </div>
          </div>

          {/* Context Cards */}
          <div className="neo-card" style={{ padding: '20px', position: 'relative', border: fetchingCtx ? '2px solid var(--accent-primary)' : '2px solid transparent', transition: 'border 0.3s' }}>
            <span style={{ position: 'absolute', top: '-12px', left: '20px', background: 'var(--bg-neumorphic)', padding: '0 10px', fontSize: '0.78rem', fontWeight: 800, color: fetchingCtx ? 'var(--accent-primary)' : 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
              {fetchingCtx ? '⏳ Fetching Live Weather…' : derived.is_live ? '🌐 Live D.C. Weather' : '📊 D.C. Climate Estimate'}
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>

              <ContextCard label="Season" value={seasonInfo.label} accent={seasonInfo.color} />
              <ContextCard label="Day Type" value={derived.workingday ? '💼 Workday' : '🏖️ Weekend / Holiday'} accent="var(--accent-primary)" />
              <ContextCard label="Weather" value={weatherInfo.label} accent={weatherInfo.color} />
              <ContextCard label="Temperature" value={`${derived.temp_c}°C`} accent="#f08c00" note="D.C. monthly avg" />

            </div>
            <div style={{ marginTop: '14px', borderTop: '1px solid rgba(0,0,0,0.06)', paddingTop: '10px', fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              {derived.is_live
                ? <>🌐 &nbsp;<strong>Source:</strong> {derived.source}. The dataset is from Washington D.C., so weather is always pulled for that city.</>
                : <>📊 &nbsp;<strong>Source:</strong> {derived.source}. Live weather unavailable for this date — using D.C. monthly averages.</>}
            </div>
          </div>

          {/* Predict Button */}
          <button onClick={handleSubmit} disabled={loading || fetchingCtx} className="neo-btn-primary"
            style={{ width: '100%', fontSize: '1.15rem', padding: '20px', display: 'flex', justifyContent: 'center', gap: '12px' }}>
            {loading ? <Activity className="animate-spin" /> : <Lightbulb />}
            {loading ? 'Running ML Model...' : 'Run AI Prediction'}
          </button>
        </div>

        {/* RIGHT: Results */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '22px', minWidth: '220px' }}>
          <ResultWell
            label="Predicted Riders This Hour"
            value={demandResult !== null ? demandResult.toLocaleString() : '—'}
            sub={<><Cpu size={15}/> Random Forest Model</>}
            big
          />
          <ResultWell
            label="Dominant Rider Type"
            value={userResult ?? '—'}
            sub={<><Activity size={15}/> Logistic Classifier</>}
          />
        </div>
      </div>

      {/* ── 24-Hour Curve ── */}
      {hourlyCurve.length > 0 && (
        <div className="neo-card animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px', animationDelay: '0.15s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
            <div className="neo-icon-well"><Activity color="var(--accent-primary)" size={24}/></div>
            <div>
              <h3 className="font-display" style={{ fontSize: '1.4rem', marginBottom: '2px' }}>24-Hour Demand Curve</h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                Full-day prediction for {MONTH_NAMES[selMonth-1]} {selDay}, {selYear} · {seasonInfo.label} · {weatherInfo.label}
              </p>
            </div>
          </div>

          <div style={{ width: '100%', height: '380px' }} className="neo-inset-well">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyCurve} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="demandGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="var(--accent-primary)" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                <XAxis dataKey="hour" axisLine={false} tickLine={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  tickFormatter={v => fmtHr(v)} interval={2}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                <ReferenceLine x={selHour} stroke="var(--accent-secondary)" strokeDasharray="4 4" strokeWidth={2}
                  label={{ value: 'Selected', position: 'top', fill: 'var(--accent-secondary)', fontSize: 11, fontWeight: 700 }}
                />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: 'var(--bg-neumorphic)', borderRadius: '14px', border: 'none', boxShadow: 'var(--shadow-extruded)' }}
                  itemStyle={{ color: 'var(--accent-primary)', fontWeight: 'bold' }}
                  labelStyle={{ color: 'var(--text-primary)', marginBottom: '4px', fontWeight: 700 }}
                  formatter={v => [v.toLocaleString(), 'Predicted Riders']}
                  labelFormatter={l => `🕐 ${fmtHr(l)}`}
                />
                <Area type="monotone" dataKey="demand" stroke="var(--accent-primary)" strokeWidth={3}
                  fillOpacity={1} fill="url(#demandGrad)" dot={false} activeDot={{ r: 6 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="neo-inset-well" style={{ padding: '20px' }}>
            <h4 className="font-display" style={{ marginBottom: '10px', fontSize: '1.1rem' }}>🤖 AI Insight</h4>
            <p style={{ color: 'var(--text-muted)', lineHeight: '1.75', fontSize: '1rem' }}>
              The <strong>Random Forest Regressor</strong> predicts demand across all 24 hours for the selected conditions.
              The dashed vertical line marks your chosen hour. Peak demand typically aligns with
              <strong> morning (7–9 AM)</strong> and <strong>evening (5–7 PM)</strong> commute windows on workdays.
              Use this curve to plan bike availability and staff rotations.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────
const ContextCard = ({ label, value, accent, note }) => (
  <div className="neo-inset-well" style={{ padding: '14px 16px', borderRadius: '12px', borderLeft: `3px solid ${accent}` }}>
    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>{label}</span>
    <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>{value}</div>
    {note && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px', fontStyle: 'italic' }}>{note}</div>}
  </div>
);

const ResultWell = ({ label, value, sub, big }) => (
  <div className="neo-inset-well" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '30px 20px', minHeight: '180px', gap: '8px' }}>
    <span style={{ color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '2px', fontSize: '0.8rem', fontWeight: 700, textAlign: 'center' }}>{label}</span>
    <strong className="font-display" style={{ fontSize: big ? '4rem' : '2.8rem', color: 'var(--accent-primary)', lineHeight: 1.1, textAlign: 'center' }}>
      {value}
    </strong>
    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>{sub}</span>
  </div>
);

export default MLPredictor;
