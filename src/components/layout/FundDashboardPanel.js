'use client';

import { useEffect, useMemo, useState } from 'react';
import { Boxes, Wallet, TrendingUp, Gift, Users, ShieldAlert, HandCoins, ArrowRight } from 'lucide-react';
import { useWorkspaceStore } from '@/lib/store/useWorkspaceStore';
import { createClient } from '@/lib/supabase/client';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { DotPattern } from '@/components/magicui/dot-pattern';
import { NumberTicker } from '@/components/magicui/number-ticker';
import RoadmapCard from '@/components/layout/RoadmapCard';
import {
  money, moneyCompact, num, canEditFund, totalOf, raisedByType, topContributors, isPaidMember, loadDemo, byProject,
  reserveBalance, loansOpsBalance, fundAccountBalance,
  PROJECT_STATUS_BY_KEY, DEMO_MEMBERS_SEED, DEMO_CONTRIBUTORS_SEED, DEMO_PROJECTS_SEED, DEMO_CONTRIBUTIONS_SEED,
  DEMO_SETTINGS_SEED, DEMO_LOANS_SEED, DEMO_LOAN_REPAYMENTS_SEED,
} from '@/lib/fund/shared';

// Active work surfaces first on the dashboard's project board since it's
// the most actionable, then prospects, then completed.
const STATUS_ORDER = { active: 0, prospect: 1, completed: 2 };
const ACCENT = '#5B9BFF';

export default function FundDashboardPanel() {
  const { workspace, activeAgencyId, agencies, userProfile, isDemo, setCurrentView } = useWorkspaceStore();
  const isMobile = useIsMobile();
  const agencyId = workspace?.agency_id || activeAgencyId || null;
  const canEdit = canEditFund(agencies, activeAgencyId, isDemo);
  const agencyName = agencies?.find((a) => a.id === activeAgencyId)?.name || 'ImpactFund';
  const contributionsKey = `demo-fund-contributions-${agencyId || 'x'}`;
  const contributorsKey = `demo-fund-contributors-${agencyId || 'x'}`;
  const projectsKey = `demo-fund-projects-${agencyId || 'x'}`;
  const membersKey = `demo-fund-members-${agencyId || 'x'}`;
  const settingsKey = `demo-fund-settings-${agencyId || 'x'}`;
  const loansKey = `demo-fund-loans-${agencyId || 'x'}`;
  const repaymentsKey = `demo-fund-loan-repayments-${agencyId || 'x'}`;

  const [contributions, setContributions] = useState([]);
  const [contributors, setContributors] = useState([]);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loans, setLoans] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (isDemo) {
        setContributions(loadDemo(contributionsKey, DEMO_CONTRIBUTIONS_SEED));
        setContributors(loadDemo(contributorsKey, DEMO_CONTRIBUTORS_SEED));
        setProjects(loadDemo(projectsKey, DEMO_PROJECTS_SEED));
        setMembers(loadDemo(membersKey, DEMO_MEMBERS_SEED));
        setSettings(loadDemo(settingsKey, DEMO_SETTINGS_SEED));
        setLoans(loadDemo(loansKey, DEMO_LOANS_SEED));
        setRepayments(loadDemo(repaymentsKey, DEMO_LOAN_REPAYMENTS_SEED));
        setLoading(false);
        return;
      }
      if (!agencyId) { setLoading(false); return; }
      const sb = createClient();
      const [{ data: contribs }, { data: c }, { data: p }, { data: m }, { data: s }, { data: l }, { data: r }] = await Promise.all([
        sb.from('fund_contributions').select('*').eq('agency_id', agencyId),
        sb.from('fund_contributors').select('id, type, name').eq('agency_id', agencyId),
        sb.from('fund_projects').select('*').eq('agency_id', agencyId).order('created_at', { ascending: false }),
        sb.from('fund_members').select('id, name').eq('agency_id', agencyId),
        sb.from('fund_settings').select('*').eq('agency_id', agencyId).maybeSingle(),
        sb.from('fund_loans').select('*').eq('agency_id', agencyId),
        sb.from('fund_loan_repayments').select('*').eq('agency_id', agencyId),
      ]);
      if (cancelled) return;
      setContributions(contribs || []); setContributors(c || []); setProjects(p || []); setMembers(m || []);
      setSettings(s || { membership_fee: 5000 });
      setLoans(l || []); setRepayments(r || []);
      setLoading(false);
    }
    load();
    if (isDemo || !agencyId) return () => { cancelled = true; };
    const sb = createClient();
    const ch = sb.channel(`fund-dashboard:${agencyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_contributions', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_contributors', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_projects', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_members', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_settings', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_loans', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_loan_repayments', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .subscribe();
    return () => { cancelled = true; sb.removeChannel(ch); };
  }, [agencyId, isDemo, contributionsKey, contributorsKey, projectsKey, membersKey, settingsKey, loansKey, repaymentsKey]);

  const investorCount = useMemo(() => contributors.filter((c) => c.type === 'investor').length, [contributors]);
  const donorCount = useMemo(() => contributors.filter((c) => c.type === 'donor').length, [contributors]);
  const totalRaised = useMemo(() => totalOf(contributions), [contributions]);
  const raised = useMemo(() => raisedByType(contributions), [contributions]);
  const leaders = useMemo(() => (canEdit ? topContributors(contributions, members, contributors, 5) : []), [contributions, members, contributors, canEdit]);
  const paidMemberCount = useMemo(() => members.filter((m) => isPaidMember(contributions, m.id, settings?.membership_fee)).length, [members, contributions, settings]);
  const raisedByProjectId = useMemo(() => {
    const map = {};
    contributions.forEach((c) => { if (c.project_id) map[c.project_id] = (map[c.project_id] || 0) + num(c.amount); });
    return map;
  }, [contributions]);
  // Every project, not just active ones — ties within a status broken by
  // whoever's raised the most.
  const boardProjects = useMemo(() => [...projects].sort((a, b) => {
    const byStatus = (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3);
    if (byStatus !== 0) return byStatus;
    return (raisedByProjectId[b.id] || 0) - (raisedByProjectId[a.id] || 0);
  }), [projects, raisedByProjectId]);

  const accountBalances = useMemo(() => ({
    reserve: reserveBalance(contributions, settings),
    loansOps: loansOpsBalance(contributions, loans, repayments),
    fund: fundAccountBalance(contributions),
  }), [contributions, loans, repayments, settings]);
  const projectsBalance = useMemo(() => projects.reduce((s, p) => s + byProject(contributions, p.id), 0), [projects, contributions]);
  const inAccountsToday = accountBalances.reserve + accountBalances.loansOps + accountBalances.fund + projectsBalance;

  const greetingName = userProfile?.full_name?.split(' ')[0] || 'there';
  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? 'Good morning' : greetingHour < 18 ? 'Good afternoon' : 'Good evening';

  const tKey = 'var(--color-text-primary, #E2EEFF)';
  const tSub = 'var(--color-text-tertiary, #6C82A3)';
  const card = {
    background: 'linear-gradient(160deg, rgba(30,79,184,0.12), rgba(255,255,255,0.02) 70%)',
    border: '1px solid rgba(91,155,255,0.16)', borderRadius: 20, padding: 20,
    boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
  };

  if (loading) return <div style={{ textAlign: 'center', color: tSub, fontSize: 12.5, padding: 60 }}>Loading ImpactFund…</div>;

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: isMobile ? '14px 12px 40px' : '8px 4px 40px' }}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>
          {agencyName}
        </div>
        <h1 style={{ fontSize: isMobile ? 21 : 26, fontWeight: 800, color: tKey, margin: 0, letterSpacing: '-.02em' }}>
          {greeting}, {greetingName}
        </h1>
      </div>

      <div className="dash-card" style={{ ...card, position: 'relative', overflow: 'hidden', marginBottom: 24 }}>
        <DotPattern className="[mask-image:radial-gradient(400px_circle_at_top_right,white,transparent)]" style={{ color: 'rgba(91,155,255,0.35)' }} />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 220 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8 }}>Total raised, all-time</div>
            <div style={{ fontSize: isMobile ? 30 : 38, fontWeight: 800, color: tKey, letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
              {money(totalRaised)}
            </div>
            <div style={{ fontSize: 12.5, color: tSub, marginTop: 8 }}>
              In the accounts today: <strong style={{ color: tKey, fontWeight: 700 }}>{money(inAccountsToday)}</strong>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(2, minmax(100px, 1fr))', gap: 14, flexShrink: 0 }}>
            <KpiTile label="Projects" value={projects.length} Icon={Boxes} />
            <KpiTile label="Investors" value={investorCount} Icon={TrendingUp} />
            <KpiTile label="Donors" value={donorCount} Icon={Gift} />
            <KpiTile label="Members" value={paidMemberCount} Icon={Users} />
          </div>
        </div>
      </div>

      {/* Forward roadmap — full width, same as HomeDashboard's placement,
          so ImpactFund gets the same year-ahead planning even though it
          never shows the generic Home dashboard. */}
      <div style={{ marginBottom: 24 }}>
        <RoadmapCard />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 20, marginBottom: 24, alignItems: 'stretch' }}>
        <div className="dash-card" style={card}>
          <h2 style={{ fontSize: 14.5, fontWeight: 800, color: tKey, margin: '0 0 18px', letterSpacing: '-.01em' }}>Money trail — by who</h2>
          <MoneyDonut
            segments={[
              { label: 'Investors', value: raised.investors, tint: '#5B9BFF' },
              { label: 'Members', value: raised.members, tint: '#E2EEFF' },
              { label: 'Donors', value: raised.donors, tint: '#2B4C85' },
              ...(raised.other > 0 ? [{ label: 'Other', value: raised.other, tint: '#3D5A8A' }] : []),
            ]}
            total={totalRaised}
          />
        </div>
        <div className="dash-card" style={card}>
          <h2 style={{ fontSize: 14.5, fontWeight: 800, color: tKey, margin: '0 0 18px', letterSpacing: '-.01em' }}>Fund accounts</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
            <AccountTile label="Reserve" value={accountBalances.reserve} Icon={ShieldAlert} />
            <AccountTile label="Loans & Operations" value={accountBalances.loansOps} Icon={HandCoins} />
            <AccountTile label="Fund Account" value={accountBalances.fund} Icon={Wallet} />
            <AccountTile label="Project Accounts" value={projectsBalance} Icon={Boxes} />
          </div>
        </div>
      </div>

      {/* Projects — every one of them, as a card, not just the active ones */}
      <div className="dash-card" style={{ ...card, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 16 }}>
          <h2 style={{ fontSize: 14.5, fontWeight: 800, color: tKey, margin: 0, letterSpacing: '-.01em' }}>Projects</h2>
          <button onClick={() => setCurrentView('fundProjects')} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', color: ACCENT, fontSize: 11.5, fontWeight: 700, fontFamily: 'inherit', padding: 0, flexShrink: 0 }}>
            See all <ArrowRight size={12} />
          </button>
        </div>
        {boardProjects.length === 0 ? (
          <div style={{ fontSize: 12.5, color: tSub, fontStyle: 'italic' }}>Nothing raising right now.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
            {boardProjects.map((p) => {
              const st = PROJECT_STATUS_BY_KEY[p.status];
              const r = raisedByProjectId[p.id] || 0;
              const pct = p.target_amount ? Math.min(100, Math.round((r / p.target_amount) * 100)) : null;
              return (
                <div
                  key={p.id}
                  className="dash-card"
                  onClick={() => setCurrentView('fundProjects')}
                  style={{
                    background: 'linear-gradient(160deg, rgba(30,79,184,0.10), rgba(255,255,255,0.015) 70%)',
                    border: '1px solid rgba(91,155,255,0.14)', borderRadius: 14, padding: 14, cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: tKey, background: 'rgba(255,255,255,0.08)', borderRadius: 999, padding: '3px 9px' }}>{st?.label}</span>
                    {pct != null && <ProgressRing pct={pct} />}
                  </div>
                  <h3 style={{ fontSize: 13.5, fontWeight: 800, color: tKey, margin: '0 0 8px', letterSpacing: '-.01em', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</h3>
                  <div style={{ fontSize: 16, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums' }}>{money(r)}</div>
                  <div style={{ fontSize: 10.5, color: tSub }}>{p.target_amount != null ? `of ${money(p.target_amount)} goal` : 'raised'}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top contributors */}
      <div className="dash-card" style={card}>
        <h2 style={{ fontSize: 14.5, fontWeight: 800, color: tKey, margin: '0 0 14px', letterSpacing: '-.01em' }}>Top contributors</h2>
        {!canEdit ? (
          <div style={{ fontSize: 12.5, color: tSub, fontStyle: 'italic' }}>Visible to managers.</div>
        ) : leaders.length === 0 ? (
          <div style={{ fontSize: 12.5, color: tSub, fontStyle: 'italic' }}>No contributions logged yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {leaders.map((l, i) => (
              <div key={`${l.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 8px', borderBottom: i < leaders.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none' }}>
                <span style={{
                  width: 24, height: 24, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 800, color: i === 0 ? '#02040A' : tKey,
                  background: i === 0 ? ACCENT : 'rgba(255,255,255,0.08)',
                }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: tKey, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</div>
                  <div style={{ fontSize: 10.5, color: tSub, textTransform: 'capitalize' }}>{l.type}</div>
                </div>
                <span style={{ fontSize: 13, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{money(l.total)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function KpiTile({ label, value, Icon }) {
  const tKey = 'var(--color-text-primary, #E2EEFF)';
  const tSub = 'var(--color-text-tertiary, #6C82A3)';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: 'rgba(91,155,255,0.16)', color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={16} /></div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.05em' }}>{label}</div>
        <div style={{ fontSize: 18, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums' }}><NumberTicker value={value} /></div>
      </div>
    </div>
  );
}

function AccountTile({ label, value, Icon }) {
  const tKey = 'var(--color-text-primary, #E2EEFF)';
  const tSub = 'var(--color-text-tertiary, #6C82A3)';
  return (
    <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(91,155,255,0.16)', color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
        <Icon size={14} />
      </div>
      <div style={{ fontSize: 10.5, color: tSub, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, color: value < 0 ? '#EF4444' : tKey, fontVariantNumeric: 'tabular-nums' }}>{money(value)}</div>
    </div>
  );
}

function MoneyDonut({ segments, total }) {
  const tKey = 'var(--color-text-primary, #E2EEFF)';
  const tSub = 'var(--color-text-tertiary, #6C82A3)';
  const shown = segments.filter((s) => s.value > 0);
  const { stops } = shown.reduce((state, s) => {
    const pct = total > 0 ? (s.value / total) * 100 : 0;
    const to = state.acc + pct;
    return { acc: to, stops: [...state.stops, `${s.tint} ${state.acc}% ${to}%`] };
  }, { acc: 0, stops: [] });
  const gradient = stops.length ? `conic-gradient(${stops.join(', ')})` : 'conic-gradient(rgba(255,255,255,0.08) 0% 100%)';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
      <div style={{ width: 128, height: 128, borderRadius: '50%', background: gradient, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <div style={{
          width: 86, height: 86, borderRadius: '50%', background: 'var(--color-bg-secondary, #0A1428)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{ fontSize: 9.5, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.04em' }}>KSh</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums' }}>{moneyCompact(total).replace('KSh ', '')}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1, minWidth: 140 }}>
        {shown.length === 0 ? (
          <div style={{ fontSize: 12.5, color: tSub, fontStyle: 'italic' }}>Nothing logged yet.</div>
        ) : shown.map((s) => (
          <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: s.tint, flexShrink: 0 }} />
            <span style={{ color: tSub, flex: 1 }}>{s.label}</span>
            <strong style={{ color: tKey, fontWeight: 800 }}>{total > 0 ? `${Math.round((s.value / total) * 100)}%` : '0%'}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProgressRing({ pct, size = 34 }) {
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.min(100, Math.max(0, pct)) / 100);
  const tint = pct >= 100 ? '#22C55E' : '#5B9BFF';
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tint} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8.5, fontWeight: 800, color: 'var(--color-text-primary, #E2EEFF)' }}>
        {pct}%
      </div>
    </div>
  );
}
