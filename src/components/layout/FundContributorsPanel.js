'use client';

import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, Gift, Plus, Wallet, Eye, Link2, Trash2, Pencil, Check, X } from 'lucide-react';
import { useWorkspaceStore } from '@/lib/store/useWorkspaceStore';
import { createClient } from '@/lib/supabase/client';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import { NumberTicker } from '@/components/magicui/number-ticker';
import { ShimmerButton } from '@/components/magicui/shimmer-button';
import {
  CONTRIBUTOR_TYPE_BY_KEY, money, num, hasAmount, canEditFund,
  loadDemo, saveDemo, DEMO_CONTRIBUTORS_SEED, DEMO_CONTRIBUTIONS_SEED, DEMO_PROJECTS_SEED,
} from '@/lib/fund/shared';

const fmtDate = (v) => v ? new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const ICON_BY_TYPE = { investor: TrendingUp, donor: Gift };

// Investors and donors used to share one "Investors & Donors" page with
// two lists side by side. They're genuinely different relationships —
// one expects a return, one doesn't, and each gets its own sidebar tab
// now — but the mechanics (add one, log a payment, see their history) are
// identical, so this one component drives both pages; FundInvestorsPanel
// and FundDonorsPanel are just `type` wrappers around it.
export default function FundContributorsPanel({ type }) {
  const typeInfo = CONTRIBUTOR_TYPE_BY_KEY[type];
  const Icon = ICON_BY_TYPE[type];
  const label = `${typeInfo.label}s`; // "Investors" / "Donors"

  const { workspace, activeAgencyId, agencies, userProfile, isDemo } = useWorkspaceStore();
  const toast = useToast();
  const isMobile = useIsMobile();
  const agencyId = workspace?.agency_id || activeAgencyId || null;
  const canEdit = canEditFund(agencies, activeAgencyId, isDemo);
  const myId = isDemo ? 'demo-you' : userProfile?.id;
  const contributorsKey = `demo-fund-contributors-${agencyId || 'x'}`;
  const contributionsKey = `demo-fund-contributions-${agencyId || 'x'}`;
  // ACR is a separate agency from ImpactFund — resolve its id from the
  // agencies this account can see (same match Sidebar uses to find ACR).
  // The investor list below is sourced straight from ACR's own pipeline
  // when this account can see it; not found at all (not superadmin, not
  // an ACR member) just means investors fall back to the old manual-add
  // flow instead — no error, nothing breaks.
  const acrAgency = agencies?.find((a) => a.slug === 'acr' || a.name?.toLowerCase().includes('acr'));
  const acrAgencyId = acrAgency?.id || null;

  const [contributors, setContributors] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [projects, setProjects] = useState([]);
  const [potentialInvestors, setPotentialInvestors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [historyId, setHistoryId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [addOpen, setAddOpen] = useState(false);
  const [aName, setAName] = useState('');
  const [aContact, setAContact] = useState('');
  const [aReturn, setAReturn] = useState('');
  const [aAmount, setAAmount] = useState('');
  const [aProjectId, setAProjectId] = useState('');
  const [aDate, setADate] = useState(() => new Date().toISOString().slice(0, 10));
  const [aNote, setANote] = useState('');
  const [saving, setSaving] = useState(false);

  const [logOpen, setLogOpen] = useState(null); // contributor
  const [mAmount, setMAmount] = useState('');
  const [mProjectId, setMProjectId] = useState('');

  const [editOpen, setEditOpen] = useState(null); // contributor being edited
  const [eName, setEName] = useState('');
  const [eContact, setEContact] = useState('');
  const [eReturn, setEReturn] = useState('');

  const [editContribId, setEditContribId] = useState(null);
  const [ecAmount, setEcAmount] = useState('');
  const [ecDate, setEcDate] = useState('');
  const [ecNote, setEcNote] = useState('');
  const [ecProjectId, setEcProjectId] = useState('');
  const [confirmDeleteContribId, setConfirmDeleteContribId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (isDemo) {
        setContributors(loadDemo(contributorsKey, DEMO_CONTRIBUTORS_SEED));
        setContributions(loadDemo(contributionsKey, DEMO_CONTRIBUTIONS_SEED));
        setProjects(DEMO_PROJECTS_SEED);
        setLoading(false);
        return;
      }
      if (!agencyId) { setLoading(false); return; }
      const sb = createClient();
      const queries = [
        sb.from('fund_contributors').select('*').eq('agency_id', agencyId).eq('type', type).order('created_at', { ascending: false }),
        sb.from('fund_contributions').select('*').eq('agency_id', agencyId),
        sb.from('fund_projects').select('id, title').eq('agency_id', agencyId),
      ];
      if (type === 'investor' && acrAgencyId) {
        queries.push(sb.from('potential_investors').select('id, name, investor_type, sector, stage_focus, ticket_min, ticket_max, ticket_currency, status').eq('agency_id', acrAgencyId).order('name'));
      }
      const [{ data: c }, { data: contribs }, { data: projs }, piRes] = await Promise.all(queries);
      if (cancelled) return;
      let finalContributors = c || [];
      const pis = piRes?.data || [];
      setPotentialInvestors(pis);
      // Investors aren't added by hand then optionally linked to ACR —
      // the list IS ACR's investor pipeline. Whoever opens this page first
      // after a new one shows up there provisions their (zero-contribution)
      // row here; the agency_id+potential_investor_id unique constraint
      // keeps two concurrent loads from ever doubling one up.
      if (type === 'investor' && acrAgencyId && canEdit && pis.length) {
        const linkedIds = new Set(finalContributors.filter((x) => x.potential_investor_id).map((x) => x.potential_investor_id));
        const missing = pis.filter((pi) => !linkedIds.has(pi.id));
        if (missing.length) {
          const { data: inserted } = await sb.from('fund_contributors')
            .upsert(missing.map((pi) => ({ agency_id: agencyId, type: 'investor', name: pi.name, potential_investor_id: pi.id, created_by: myId })), { onConflict: 'agency_id,potential_investor_id', ignoreDuplicates: true })
            .select();
          if (!cancelled && inserted?.length) finalContributors = [...inserted, ...finalContributors];
        }
      }
      if (cancelled) return;
      setContributors(finalContributors); setContributions(contribs || []); setProjects(projs || []);
      setLoading(false);
    }
    load();
    if (isDemo || !agencyId) return () => { cancelled = true; };
    const sb = createClient();
    let channel = sb.channel(`fund-contributors-${type}:${agencyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_contributors', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fund_contributions', filter: `agency_id=eq.${agencyId}` }, () => !cancelled && load());
    if (type === 'investor' && acrAgencyId) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'potential_investors', filter: `agency_id=eq.${acrAgencyId}` }, () => !cancelled && load());
    }
    const ch = channel.subscribe();
    return () => { cancelled = true; sb.removeChannel(ch); };
  }, [agencyId, isDemo, type, contributorsKey, contributionsKey, acrAgencyId, canEdit, myId]);

  const totalsById = useMemo(() => {
    const map = {};
    contributions.forEach((c) => { if (c.contributor_id) map[c.contributor_id] = (map[c.contributor_id] || 0) + num(c.amount); });
    return map;
  }, [contributions]);

  // Demo mode loads the whole contributors seed (both types) since it's
  // all one localStorage array — filter to this page's type client-side.
  // The real query above already scopes it with .eq('type', type).
  const rows = useMemo(
    () => contributors.filter((c) => c.type === type).map((c) => ({ ...c, total: totalsById[c.id] || 0 })).sort((a, b) => b.total - a.total),
    [contributors, totalsById, type]
  );
  const grandTotal = rows.reduce((s, c) => s + c.total, 0);
  const projectName = (id) => projects.find((p) => p.id === id)?.title || null;

  const historyContributor = rows.find((r) => r.id === historyId);
  const historyList = contributions.filter((c) => c.contributor_id === historyId);

  const resetAdd = () => {
    setAName(''); setAContact(''); setAReturn(''); setAAmount(''); setAProjectId(''); setANote('');
    setADate(new Date().toISOString().slice(0, 10));
  };

  // Manual add is donor-only now (and the fallback for an investor whose
  // ACR pipeline this account can't see) — a visible ACR pipeline means
  // the investor list is provisioned automatically, never by hand.
  const addContributor = async () => {
    const amount = num(aAmount);
    if (!aName.trim() || !hasAmount(aAmount)) return;
    setSaving(true);
    const contributorRow = {
      type, name: aName.trim(), contact: aContact.trim() || null,
      expected_return: type === 'investor' ? (aReturn.trim() || null) : null,
      created_by: myId,
    };
    const contribBase = { category: typeInfo.category, amount, project_id: aProjectId || null, description: aNote.trim() || null, created_at: new Date(aDate).toISOString() };
    if (isDemo) {
      const newId = `demo-${Date.now()}`;
      const nextContributors = [{ ...contributorRow, id: newId }, ...contributors];
      const nextContributions = [{ ...contribBase, id: `demo-${Date.now()}-c`, contributor_id: newId }, ...contributions];
      setContributors(nextContributors); saveDemo(contributorsKey, nextContributors);
      setContributions(nextContributions); saveDemo(contributionsKey, nextContributions);
      setSaving(false); setAddOpen(false); resetAdd();
      toast.success('Added', `${contributorRow.name} is now on the money trail.`);
      return;
    }
    const sb = createClient();
    const { data: created, error } = await sb.from('fund_contributors').insert({ ...contributorRow, agency_id: agencyId }).select().single();
    if (error) { setSaving(false); toast.error('Could not add', error.message); return; }
    const { error: e2 } = await sb.from('fund_contributions').insert({ ...contribBase, agency_id: agencyId, contributor_id: created.id, created_by: myId });
    setSaving(false);
    if (e2) { toast.error('Added, but the contribution failed to log', e2.message); return; }
    setAddOpen(false); resetAdd();
    toast.success('Added', `${contributorRow.name} is now on the money trail.`);
  };

  const openLog = (contributor) => { setMAmount(''); setMProjectId(''); setLogOpen(contributor); };

  const saveLog = async () => {
    const amount = num(mAmount);
    if (!hasAmount(mAmount) || !logOpen) return;
    setSaving(true);
    const row = { contributor_id: logOpen.id, category: typeInfo.category, amount, project_id: mProjectId || null, description: null, created_by: myId, created_at: new Date().toISOString() };
    if (isDemo) {
      const next = [{ ...row, id: `demo-${Date.now()}` }, ...contributions];
      setContributions(next); saveDemo(contributionsKey, next);
      setSaving(false); setLogOpen(null);
      toast.success('Contribution logged', money(amount));
      return;
    }
    const { error } = await createClient().from('fund_contributions').insert({ ...row, agency_id: agencyId });
    setSaving(false);
    if (error) { toast.error('Could not save', error.message); return; }
    setLogOpen(null);
    toast.success('Contribution logged', money(amount));
  };

  const openEdit = (c) => {
    setEName(c.name); setEContact(c.contact || ''); setEReturn(c.expected_return || '');
    setEditOpen(c);
  };

  // Name stays read-only for an ACR-sourced investor (it's the link to ACR's
  // own pipeline record) — contact and expected return are always local-only
  // fields, editable either way.
  const saveEdit = async () => {
    if (!eName.trim() || !editOpen) return;
    setSaving(true);
    const patch = {
      ...(editOpen.potential_investor_id ? {} : { name: eName.trim() }),
      contact: eContact.trim() || null,
      expected_return: type === 'investor' ? (eReturn.trim() || null) : null,
    };
    if (isDemo) {
      const next = contributors.map((c) => (c.id === editOpen.id ? { ...c, ...patch } : c));
      setContributors(next); saveDemo(contributorsKey, next);
      setSaving(false); setEditOpen(null);
      toast.success('Saved');
      return;
    }
    const { error } = await createClient().from('fund_contributors').update(patch).eq('id', editOpen.id);
    setSaving(false);
    if (error) { toast.error('Could not save', error.message); return; }
    setEditOpen(null);
    toast.success('Saved');
  };

  const openContribEdit = (c) => {
    setEcAmount(String(c.amount)); setEcDate(new Date(c.created_at).toISOString().slice(0, 10)); setEcNote(c.description || '');
    setEcProjectId(c.project_id || '');
    setEditContribId(c.id);
  };

  const saveContribEdit = async () => {
    const amount = num(ecAmount);
    if (!hasAmount(ecAmount) || !editContribId) return;
    setSaving(true);
    const patch = { amount, description: ecNote.trim() || null, created_at: new Date(ecDate).toISOString(), project_id: ecProjectId || null };
    if (isDemo) {
      const next = contributions.map((c) => (c.id === editContribId ? { ...c, ...patch } : c));
      setContributions(next); saveDemo(contributionsKey, next);
      setSaving(false); setEditContribId(null);
      toast.success('Saved');
      return;
    }
    const { error } = await createClient().from('fund_contributions').update(patch).eq('id', editContribId);
    setSaving(false);
    if (error) { toast.error('Could not save', error.message); return; }
    setEditContribId(null);
    toast.success('Saved');
  };

  const removeContribution = async (id) => {
    setConfirmDeleteContribId(null);
    if (editContribId === id) setEditContribId(null);
    if (isDemo) {
      const next = contributions.filter((c) => c.id !== id);
      setContributions(next); saveDemo(contributionsKey, next);
      toast.success('Entry deleted');
      return;
    }
    const { error } = await createClient().from('fund_contributions').delete().eq('id', id);
    if (error) { toast.error('Could not delete', error.message); return; }
    toast.success('Entry deleted');
  };

  // Everything about a deleted contributor goes with them — their logged
  // contributions are removed too, not just unlinked (fund_contributions.
  // contributor_id cascades). An ACR-sourced investor who's still in
  // ACR's pipeline will simply reappear with a fresh, zero-contribution
  // row next load.
  const removeContributor = async (id) => {
    setConfirmDeleteId(null);
    if (historyId === id) setHistoryId(null);
    if (isDemo) {
      const nextContributors = contributors.filter((c) => c.id !== id);
      setContributors(nextContributors); saveDemo(contributorsKey, nextContributors);
      const nextContributions = contributions.filter((c) => c.contributor_id !== id);
      setContributions(nextContributions); saveDemo(contributionsKey, nextContributions);
      toast.success(`${typeInfo.label} deleted`);
      return;
    }
    const { error } = await createClient().from('fund_contributors').delete().eq('id', id);
    if (error) { toast.error('Could not delete', error.message); return; }
    toast.success(`${typeInfo.label} deleted`);
  };

  const tKey = 'var(--color-text-primary, #E2EEFF)';
  const tSub = 'var(--color-text-tertiary, #6C82A3)';
  const card = {
    background: 'linear-gradient(160deg, rgba(30,79,184,0.12), rgba(255,255,255,0.02) 70%)',
    border: '1px solid rgba(91,155,255,0.16)', borderRadius: 20, padding: 20,
    boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
  };

  if (loading) return <div style={{ textAlign: 'center', color: tSub, fontSize: 12.5, padding: 60 }}>Loading {label.toLowerCase()}…</div>;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: isMobile ? '14px 12px 40px' : '8px 4px 40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 22, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 42, height: 42, borderRadius: 12, background: `${typeInfo.tint}26`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: typeInfo.tint }}>
            <Icon size={22} />
          </div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 800, color: tKey, letterSpacing: '-.02em' }}>{label}</div>
            <div style={{ fontSize: 12.5, color: tSub }}>{typeInfo.blurb} — money from outside the membership</div>
          </div>
        </div>
        {canEdit && !(type === 'investor' && acrAgencyId) && (
          <ShimmerButton onClick={() => setAddOpen(true)} background={`linear-gradient(135deg, ${typeInfo.tint}CC, ${typeInfo.tint})`} className="gap-2 text-[13px] font-bold">
            <Plus size={15} /> Add {typeInfo.label.toLowerCase()}
          </ShimmerButton>
        )}
      </div>

      {/* Totals strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14, marginBottom: 20 }}>
        <div style={card}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>Total from {label.toLowerCase()}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: typeInfo.tint, fontVariantNumeric: 'tabular-nums' }}>KSh <NumberTicker value={grandTotal} /></div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>{label}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums' }}>{rows.length}</div>
        </div>
      </div>

      <div className="dash-card" style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--color-divider, rgba(255,255,255,0.06))', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 8, height: 8, borderRadius: 3, background: typeInfo.tint, flexShrink: 0 }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: tKey }}>{label} ({rows.length})</span>
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: tSub, fontSize: 12.5, fontStyle: 'italic' }}>No {label.toLowerCase()} yet.</div>
        ) : rows.map((c) => (
          <div key={c.id} style={{ borderBottom: '1px solid var(--color-divider, rgba(255,255,255,0.06))' }}>
            <div
              onClick={() => setHistoryId(c.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', cursor: 'pointer' }}
            >
              <div style={{ width: 32, height: 32, borderRadius: '50%', flexShrink: 0, background: `${typeInfo.tint}22`, color: typeInfo.tint, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                {c.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: tKey, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
                {c.contact && <div style={{ fontSize: 10.5, color: tSub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.contact}</div>}
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{money(c.total)}</div>
              <button
                onClick={(e) => { e.stopPropagation(); setHistoryId(c.id); }}
                title="View contributions"
                style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.06)', color: tSub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Eye size={14} />
              </button>
              {canEdit && (
                <button
                  onClick={(e) => { e.stopPropagation(); openEdit(c); }}
                  title={`Edit this ${typeInfo.label.toLowerCase()}`}
                  style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.06)', color: tSub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Pencil size={12} />
                </button>
              )}
              {canEdit && (
                <button
                  onClick={(e) => { e.stopPropagation(); openLog(c); }}
                  title={`Log a payment from this ${typeInfo.label.toLowerCase()}`}
                  style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: `${typeInfo.tint}22`, color: typeInfo.tint, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Plus size={14} />
                </button>
              )}
              {canEdit && !c.potential_investor_id && (
                <button
                  onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(c.id); }}
                  title={`Delete this ${typeInfo.label.toLowerCase()}`}
                  style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(239,68,68,0.14)', color: '#EF4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            {confirmDeleteId === c.id && (
              <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px 12px' }}>
                <span style={{ fontSize: 11.5, color: '#EF4444', fontWeight: 600, flex: 1, lineHeight: 1.4 }}>
                  Delete {c.name}? Everything they&rsquo;ve contributed is deleted too. This can&rsquo;t be undone.
                </span>
                <button className="fund-btn" style={{ height: 30, fontSize: 11.5, background: 'linear-gradient(135deg,#B91C1C,#EF4444)', border: 'none', color: '#fff', flexShrink: 0 }} onClick={() => removeContributor(c.id)}>Delete</button>
                <button className="fund-btn" style={{ height: 30, fontSize: 11.5, flexShrink: 0 }} onClick={() => setConfirmDeleteId(null)}>Cancel</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* History modal */}
      <Modal isOpen={!!historyId} onClose={() => { setHistoryId(null); setEditContribId(null); setConfirmDeleteContribId(null); }} title={historyContributor ? `${historyContributor.name}'s contributions` : 'Contributions'} maxWidth="440px">
        {historyContributor && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="card-icon-badge" style={{ width: 30, height: 30, borderRadius: 9, background: `${typeInfo.tint}22`, color: typeInfo.tint, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Wallet size={15} /></div>
              <div>
                {historyContributor.contact && <div style={{ fontSize: 11.5, color: tSub, marginBottom: 1 }}>{historyContributor.contact}</div>}
                <div style={{ fontSize: 18, fontWeight: 800, color: tKey, fontVariantNumeric: 'tabular-nums' }}>KSh <NumberTicker value={historyContributor.total} /></div>
              </div>
            </div>
            {historyContributor.expected_return && <div style={{ fontSize: 12, color: tSub }}>Expects <strong style={{ color: tKey }}>{historyContributor.expected_return}</strong></div>}
            {type === 'investor' && historyContributor.potential_investor_id && (() => {
              const linked = acrAgencyId ? potentialInvestors.find((pi) => pi.id === historyContributor.potential_investor_id) : null;
              return (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(91,155,255,0.08)', border: '1px solid rgba(91,155,255,0.18)' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: tSub, textTransform: 'uppercase', letterSpacing: '.05em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Link2 size={11} /> From ACR
                  </span>
                  {linked ? (
                    <div style={{ marginTop: 6 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: tKey }}>{linked.name}</div>
                      <div style={{ fontSize: 11, color: tSub, marginTop: 2 }}>
                        {[
                          linked.investor_type,
                          linked.sector,
                          (linked.ticket_min || linked.ticket_max) ? `${linked.ticket_currency} ${linked.ticket_min ? num(linked.ticket_min).toLocaleString() : '?'}–${linked.ticket_max ? num(linked.ticket_max).toLocaleString() : '?'}` : null,
                          linked.status,
                        ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: tSub, fontStyle: 'italic', marginTop: 4 }}>ACR details not visible to you.</div>
                  )}
                </div>
              );
            })()}
            {historyList.length === 0 ? (
              <div style={{ fontSize: 12.5, color: tSub, fontStyle: 'italic' }}>No contributions logged yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                {historyList.map((c) => (
                  <div key={c.id} style={{ borderRadius: 10, background: 'rgba(255,255,255,0.03)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px' }}>
                      {editContribId === c.id ? (
                        <>
                          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <input className="fund-input" style={{ height: 30 }} type="number" inputMode="decimal" autoFocus value={ecAmount} onChange={(e) => setEcAmount(e.target.value)} placeholder="Amount" />
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input className="fund-input" style={{ height: 30, flex: 1 }} type="date" value={ecDate} onChange={(e) => setEcDate(e.target.value)} />
                              <input className="fund-input" style={{ height: 30, flex: 1 }} value={ecNote} onChange={(e) => setEcNote(e.target.value)} placeholder="Note" />
                            </div>
                            <select className="fund-input" style={{ height: 30 }} value={ecProjectId} onChange={(e) => setEcProjectId(e.target.value)}>
                              <option value="">General fund — not earmarked</option>
                              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                            </select>
                          </div>
                          <button onClick={saveContribEdit} disabled={saving || !hasAmount(ecAmount)} title="Save" style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(34,197,94,0.16)', color: '#22C55E', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={14} />
                          </button>
                          <button onClick={() => setEditContribId(null)} title="Cancel" style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.06)', color: tSub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <X size={14} />
                          </button>
                        </>
                      ) : (
                        <>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: tKey }}>
                              {c.project_id ? (projectName(c.project_id) || 'A project') : 'General fund'}
                            </div>
                            <div style={{ fontSize: 10.5, color: tSub }}>{fmtDate(c.created_at)}{c.description ? ` · ${c.description}` : ''}</div>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--color-success-text, #22C55E)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>+{money(c.amount)}</div>
                          {canEdit && (
                            <button onClick={() => { setConfirmDeleteContribId(null); openContribEdit(c); }} title="Edit this contribution" style={{ flexShrink: 0, width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(255,255,255,0.06)', color: tSub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Pencil size={11} />
                            </button>
                          )}
                          {canEdit && (
                            <button onClick={() => setConfirmDeleteContribId(c.id)} title="Delete this contribution" style={{ flexShrink: 0, width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(239,68,68,0.14)', color: '#EF4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Trash2 size={11} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {confirmDeleteContribId === c.id && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px 8px' }}>
                        <span style={{ fontSize: 11, color: '#EF4444', fontWeight: 600, flex: 1 }}>Delete this {money(c.amount)} entry?</span>
                        <button className="fund-btn" style={{ height: 26, fontSize: 11, padding: '0 10px', background: 'linear-gradient(135deg,#B91C1C,#EF4444)', border: 'none', color: '#fff', flexShrink: 0 }} onClick={() => removeContribution(c.id)}>Delete</button>
                        <button className="fund-btn" style={{ height: 26, fontSize: 11, padding: '0 10px', flexShrink: 0 }} onClick={() => setConfirmDeleteContribId(null)}>Cancel</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add a contributor — their details plus the contribution that comes with adding them */}
      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title={`Add ${typeInfo.label.toLowerCase()}`} maxWidth="420px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Name</span>
            <input className="fund-input" value={aName} onChange={(e) => setAName(e.target.value)} placeholder="Person or organisation" />
          </label>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Contact</span>
            <input className="fund-input" value={aContact} onChange={(e) => setAContact(e.target.value)} placeholder="Phone or email" />
          </label>
          {type === 'investor' && (
            <label style={{ display: 'block' }}>
              <span className="fund-label">Expected return (optional)</span>
              <input className="fund-input" value={aReturn} onChange={(e) => setAReturn(e.target.value)} placeholder="e.g. 12% annually" />
            </label>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ display: 'block' }}>
              <span className="fund-label">Amount sent (KES)</span>
              <input className="fund-input" type="number" inputMode="decimal" value={aAmount} onChange={(e) => setAAmount(e.target.value)} placeholder="50000" />
            </label>
            <label style={{ display: 'block' }}>
              <span className="fund-label">Date</span>
              <input className="fund-input" type="date" value={aDate} onChange={(e) => setADate(e.target.value)} />
            </label>
          </div>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Project (optional)</span>
            <select className="fund-input" value={aProjectId} onChange={(e) => setAProjectId(e.target.value)}>
              <option value="">General fund — not earmarked</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </label>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Note (optional)</span>
            <textarea className="fund-input" rows={2} value={aNote} onChange={(e) => setANote(e.target.value)} placeholder="e.g. Wire reference" />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button className="fund-btn" onClick={() => setAddOpen(false)}>Cancel</button>
            <button className="fund-btn primary" onClick={addContributor} disabled={saving || !aName.trim() || !hasAmount(aAmount)}>{saving ? 'Saving…' : 'Add'}</button>
          </div>
        </div>
      </Modal>

      {/* Edit a contributor's own details */}
      <Modal isOpen={!!editOpen} onClose={() => setEditOpen(null)} title={`Edit ${typeInfo.label.toLowerCase()}`} maxWidth="420px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Name</span>
            {editOpen?.potential_investor_id ? (
              <div style={{ fontSize: 13, color: tSub, display: 'flex', alignItems: 'center', gap: 6, padding: '9px 0' }}>
                <Link2 size={12} /> {eName} <span style={{ fontSize: 10.5, fontStyle: 'italic' }}>— synced from ACR, name isn&rsquo;t editable here</span>
              </div>
            ) : (
              <input className="fund-input" value={eName} onChange={(e) => setEName(e.target.value)} placeholder="Person or organisation" />
            )}
          </label>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Contact</span>
            <input className="fund-input" value={eContact} onChange={(e) => setEContact(e.target.value)} placeholder="Phone or email" />
          </label>
          {type === 'investor' && (
            <label style={{ display: 'block' }}>
              <span className="fund-label">Expected return (optional)</span>
              <input className="fund-input" value={eReturn} onChange={(e) => setEReturn(e.target.value)} placeholder="e.g. 12% annually" />
            </label>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button className="fund-btn" onClick={() => setEditOpen(null)}>Cancel</button>
            <button className="fund-btn primary" onClick={saveEdit} disabled={saving || !eName.trim()}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </Modal>

      {/* Log a payment */}
      <Modal isOpen={!!logOpen} onClose={() => setLogOpen(null)} title={`Log a payment — ${logOpen?.name || ''}`} maxWidth="340px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Amount (KES)</span>
            <input className="fund-input" type="number" inputMode="decimal" autoFocus value={mAmount} onChange={(e) => setMAmount(e.target.value)} placeholder="50000" />
          </label>
          <label style={{ display: 'block' }}>
            <span className="fund-label">Project (optional)</span>
            <select className="fund-input" value={mProjectId} onChange={(e) => setMProjectId(e.target.value)}>
              <option value="">General fund — not earmarked</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button className="fund-btn" onClick={() => setLogOpen(null)}>Cancel</button>
            <button className="fund-btn primary" onClick={saveLog} disabled={saving || !hasAmount(mAmount)}>Save</button>
          </div>
        </div>
      </Modal>

      <style jsx global>{`
        .fund-label { display: block; font-size: 10.5px; font-weight: 700; color: var(--color-text-tertiary); text-transform: uppercase; letter-spacing: .05em; margin-bottom: 5px; }
        .fund-input {
          width: 100%; box-sizing: border-box; height: 38px; padding: 0 12px; border-radius: 10px; font-size: 13px;
          background: var(--color-bg-tertiary); border: 1px solid var(--color-border);
          color: var(--color-text-primary); font-family: inherit; outline: none; transition: .12s;
        }
        textarea.fund-input { height: auto; padding: 8px 12px; resize: vertical; }
        .fund-input:focus { border-color: var(--color-border-active); box-shadow: 0 0 0 3px rgba(48,108,236,.12); }
        .fund-btn {
          display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 16px; border-radius: 10px;
          border: 1px solid var(--color-border); background: var(--color-bg-tertiary); color: var(--color-text-primary);
          font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer; white-space: nowrap; transition: .12s;
        }
        .fund-btn:hover { border-color: var(--color-border-active); }
        .fund-btn.primary { background: linear-gradient(135deg,#1E4FB8,#306CEC); border: none; color: #fff; }
        .fund-btn.primary:disabled { opacity: .5; cursor: not-allowed; }
      `}</style>
    </div>
  );
}
