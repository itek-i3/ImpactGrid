'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Image from 'next/image';
import logoImg from '../../../public/logo3.png';
import {
  Plus,
  SquarePen,
  NotepadText,
  ShieldCheck,
  MessageSquare,
  ChevronRight,
  Building2,
  Check,
  Trash2,
  RotateCcw,
  Search,
  X,
  Timer,
  Home,
  Target,
  CalendarDays,
  Wallet,
  TrendingUp,
  PiggyBank,
  Sparkles,
  Lock,
  Landmark,
  Boxes,
  Users,
  LayoutDashboard,
  HeartHandshake,
  Gift,
  Repeat,
  HandCoins,
  IdCard,
  Layers,
  CircleUser,
} from 'lucide-react';
import { useWorkspaceStore, SIDEBAR_WIDTH, clampSidebarWidth } from '@/lib/store/useWorkspaceStore';
import { isImpactFundAgency, isFundPlainMember as isFundPlainMemberOf } from '@/lib/fund/shared';
import { useSessionStore } from '@/lib/store/useSessionStore';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import PageTree from './PageTree';
import Modal from '@/components/ui/Modal';
import ImgOrFallback from '@/components/ui/ImgOrFallback';
import styles from '@/styles/layout.module.css';

function ImpactLogo({ size = 28 }) {
  const sq = (x, y, fill, k) => (
    <rect key={k} x={x} y={y} width="7" height="7" rx="2" fill={fill} />
  );
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none">
      {sq(0,   0,   '#5B9BFF', 'a')}
      {sq(9.5, 0,   '#ffffff33', 'b')}
      {sq(19,  0,   '#ffffff18', 'c')}
      {sq(0,   9.5, '#ffffff18', 'd')}
      {sq(9.5, 9.5, '#306CEC', 'e')}
      {sq(19,  9.5, '#5B9BFF', 'f')}
      {sq(0,   19,  '#5B9BFF', 'g')}
      {sq(9.5, 19,  '#F5A623', 'h')}
      {sq(19,  19,  '#306CEC', 'i')}
    </svg>
  );
}

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    workspace,
    pages,
    currentPage,
    currentView,
    setCurrentPage,
    setCurrentView,
    sidebarOpen,
    toggleSidebar,
    setSidebarOpen,
    addPage,
    restorePage,
    permanentlyDeletePage,
    emptyTrash,
    userProfile,
    isDemo,
    agencies,
    activeAgencyId,
    switchAgency,
    sidebarWidth,
    setSidebarWidth,
    resetSidebarWidth,
    hydrateSidebarWidth,
  } = useWorkspaceStore();

  const { session: activeSession, teamSessions, openSessionModal } = useSessionStore();
  const liveTeamCount = teamSessions.filter((s) => s.status === 'active' || s.status === 'paused').length;

  const isMobile = useIsMobile();
  // On phones the sidebar is an overlay drawer — anything that navigates away
  // or opens its own modal should close it, or it's left covering the screen.
  const closeMobileSidebar = useCallback(() => { if (isMobile) setSidebarOpen(false); }, [isMobile, setSidebarOpen]);

  // ── Resizable width ──
  // Dragging writes the width straight to the --sidebar-width variable on <html> (no
  // React re-render per pointer move) and commits it to the store — which persists
  // it — once on release. The keyboard steps it, Enter / double-click resets it.
  const asideRef = useRef(null);
  const liveWidthRef = useRef(sidebarWidth);
  const [resizing, setResizing] = useState(false);
  useEffect(() => { hydrateSidebarWidth(); }, [hydrateSidebarWidth]);

  const startResize = useCallback((e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const left = asideRef.current ? asideRef.current.getBoundingClientRect().left : 0;
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    liveWidthRef.current = useWorkspaceStore.getState().sidebarWidth;
    let moved = false;
    let done = false;
    setResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev) => {
      moved = true;
      const w = clampSidebarWidth(ev.clientX - left);
      liveWidthRef.current = w;
      document.documentElement.style.setProperty('--sidebar-width', `${w}px`);
    };
    const end = () => {
      if (done) return;
      done = true;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      handle.removeEventListener('lostpointercapture', end);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setResizing(false);
      if (moved) setSidebarWidth(liveWidthRef.current);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('lostpointercapture', end);
  }, [setSidebarWidth]);

  const onResizeKey = (e) => {
    const step = e.shiftKey ? 48 : 16;
    const target = { ArrowLeft: sidebarWidth - step, ArrowRight: sidebarWidth + step, Home: SIDEBAR_WIDTH.min, End: SIDEBAR_WIDTH.max }[e.key];
    if (target !== undefined) { e.preventDefault(); setSidebarWidth(target); }
    else if (e.key === 'Enter') { e.preventDefault(); resetSidebarWidth(); }
  };

  const [agencySwitcherOpen, setAgencySwitcherOpen] = useState(false);
  const agencyPickerRef = useRef(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashSearch, setTrashSearch] = useState('');
  const [copyModal, setCopyModal] = useState({ open: false, page: null });
  const [allWorkspaces, setAllWorkspaces] = useState([]);
  const [selectedWorkspaces, setSelectedWorkspaces] = useState([]);
  const [copying, setCopying] = useState(false);
  const [copyResult, setCopyResult] = useState(null);

  // On phones the sidebar is an overlay drawer — start it closed so the app opens
  // on content, not the menu.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 768px)').matches) {
      useWorkspaceStore.getState().setSidebarOpen(false);
    }
  }, []);

  // Close agency switcher on outside click — use mousedown but only if outside the picker
  useEffect(() => {
    if (!agencySwitcherOpen) return;
    const handler = (e) => {
      if (agencyPickerRef.current && !agencyPickerRef.current.contains(e.target)) {
        setAgencySwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [agencySwitcherOpen]);

  // Fetch target workspaces when copy modal opens
  useEffect(() => {
    if (!copyModal.open) return;

    async function loadTargets() {
      // Reset any prior selection/result before loading fresh targets.
      setSelectedWorkspaces([]);
      setCopyResult(null);
      setAllWorkspaces([]);

      // Try admin agencies endpoint first (works for superadmins, gives cross-agency list)
      try {
        const res = await fetch('/os/api/admin/agencies');
        if (res.ok) {
          const { data } = await res.json();
          const targets = (data || [])
            .filter((a) => a.workspaceId && a.workspaceId !== workspace?.id)
            .map((a) => ({ id: a.workspaceId, name: a.name, icon: '🏢' }));
          if (targets.length > 0) {
            setAllWorkspaces(targets);
            return;
          }
        }
      } catch (_) {}

      // Fallback: same-agency workspaces (for managers)
      try {
        const res = await fetch('/os/api/workspaces');
        if (res.ok) {
          const { data } = await res.json();
          setAllWorkspaces((data || []).filter((w) => w.id !== workspace?.id));
        }
      } catch (_) {}
    }

    loadTargets();
  }, [copyModal.open, workspace?.id]);

  const handleCopyToWorkspaces = useCallback(async () => {
    if (!copyModal.page || selectedWorkspaces.length === 0) return;
    setCopying(true);
    setCopyResult(null);
    const results = await Promise.allSettled(
      selectedWorkspaces.map((wid) =>
        fetch(`/os/api/workspaces/${wid}/copy-page`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pageId: copyModal.page.id }),
        })
      )
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    setCopyResult(failed === 0 ? 'success' : `${failed} failed`);
    setCopying(false);
  }, [copyModal.page, selectedWorkspaces]);

  const favoritePages = pages.filter((p) => p.isFavorite && !p.isArchived);
  const archivedPages = pages.filter((p) => p.isArchived);

  // ImpactFund runs a completely different, much simpler sidebar — just its
  // own tabs, none of the generic workspace sections (Home, Team, Finance,
  // Personal, Pages, Trash) that every other agency gets. Both checks live
  // in shared.js now, the same ones WorkspaceClient uses to actually gate
  // which panel renders — not just which button shows here.
  const isImpactFund = isImpactFundAgency(agencies, activeAgencyId);
  // A plain member (not manager/superadmin, and not the demo walkthrough)
  // only gets Projects and their own profile — the fund's totals, the full
  // member roster, loans and settings stay manager-only.
  const isFundPlainMember = isFundPlainMemberOf(agencies, activeAgencyId, isDemo);

  const handleOpenPage = useCallback((page) => {
    setCurrentPage(page);
    if (pathname !== '/') router.push('/');
    closeMobileSidebar();
  }, [setCurrentPage, pathname, router, closeMobileSidebar]);

  const handleNewPage = useCallback(async () => {
    const newId = await addPage({ title: '', icon: '📄', parentId: null, isDatabase: false });
    if (newId) {
      const freshPage = useWorkspaceStore.getState().pages.find((p) => p.id === newId);
      if (freshPage) setCurrentPage(freshPage);
      if (pathname !== '/') router.push('/');
      closeMobileSidebar();
    }
  }, [addPage, setCurrentPage, pathname, router, closeMobileSidebar]);

  // Personal pages are visible/editable only to the user who made them — open
  // to every role, unlike the shared Pages tree above which members can only read.
  const handleNewPersonalPage = useCallback(async () => {
    const newId = await addPage({ title: '', icon: '📄', parentId: null, isDatabase: false, isPersonal: true });
    if (newId) {
      const freshPage = useWorkspaceStore.getState().pages.find((p) => p.id === newId);
      if (freshPage) setCurrentPage(freshPage);
      if (pathname !== '/') router.push('/');
      closeMobileSidebar();
    }
  }, [addPage, setCurrentPage, pathname, router, closeMobileSidebar]);

  return (
    <>
      <aside
        ref={asideRef}
        className={`${styles.sidebar} ${!sidebarOpen ? styles.sidebarCollapsed : ''} ${resizing ? styles.sidebarResizing : ''}`}
        style={{
          background: 'var(--color-sidebar-surface, rgba(0,0,0,0.88))',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          boxShadow: 'var(--shadow-sidebar, 4px 0 32px rgba(0,0,0,0.60))',
        }}
      >
        {/* ── Header ── */}
        <div style={{
          padding: '23px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexShrink: 0,
          borderBottom: '1px solid rgba(48,108,236,0.15)',
        }}>
          {sidebarOpen && (
            <>
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, overflow: 'hidden',
                background: workspace?.logoUrl ? 'transparent' : undefined,
              }}>
                <ImgOrFallback src={workspace?.logoUrl} alt="Logo" imgStyle={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 8 }}
                  fallback={<Image src={logoImg} width={32} height={32} alt="Logo" style={{ objectFit: 'contain' }} />} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="display" style={{
                  color: '#fff', fontWeight: 700, fontSize: 15,
                  letterSpacing: '-.01em', lineHeight: 1,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {(workspace?.name || '').replace(/\s*workspace\s*$/i, '') || 'My Space'}
                </div>
              </div>
            </>
          )}
        </div>

        {sidebarOpen && (
          <>
            {/* Scrolls as one region so header/footer stay pinned no matter
                how much nav + page-tree content there is. */}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {!isImpactFund && (
              <>
            {/* ── Quick Actions ── */}
            <nav style={{ padding: '8px 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
              {/* Home — always first */}
              <button
                className="ig-nav"
                onClick={() => { setCurrentPage(null); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                style={!currentPage && !currentView ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
              >
                <Home size={15} />
                <span>Home</span>
              </button>

              {userProfile?.role === 'superadmin' && (
                <button
                  className="ig-nav"
                  onClick={() => { router.push('/admin'); closeMobileSidebar(); }}
                  style={{
                    color: '#5B9BFF', fontWeight: 600,
                    ...(pathname.startsWith('/admin') ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}),
                  }}
                >
                  <ShieldCheck size={15} />
                  <span>Admin Panel</span>
                </button>
              )}

            </nav>

            {/* ── Team ── */}
            <div className={styles.sidebarSectionLabel}>
              <span className={styles.sidebarSectionTitle}>Team</span>
            </div>
            <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <button
                className="ig-nav"
                onClick={() => { router.push(`/chat${workspace?.id ? `?workspaceId=${workspace.id}` : ''}`); closeMobileSidebar(); }}
                style={pathname === '/chat' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
              >
                <MessageSquare size={15} />
                <span>Chat Room</span>
              </button>

              <button
                className="ig-nav"
                onClick={() => { setCurrentView('meetings'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                style={currentView === 'meetings' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
              >
                <CalendarDays size={15} />
                <span>Meetings</span>
              </button>
            </nav>

            {/* ── Finance — every agency's own manager/superadmin gets this, not just ACR.
                 ACR keeps the "Finance Log" name (it tracks several businesses day by
                 day, and now year by year too); every other agency sees its own name
                 instead — "itek Finance". ── */}
            {['manager', 'superadmin'].includes(userProfile?.role) && (() => {
              const currentAgencyName = agencies?.find(a => a.id === activeAgencyId)?.name || '';
              const isAcrAgency = currentAgencyName.toLowerCase().includes('acr');
              const financeLabel = isAcrAgency ? 'Finance Log' : (currentAgencyName ? `${currentAgencyName} Finance` : 'Finance');
              return (
                <>
                  <div className={styles.sidebarSectionLabel}>
                    <span className={styles.sidebarSectionTitle}>Finance</span>
                  </div>
                  <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('finance'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'finance' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <Wallet size={15} />
                      <span>{financeLabel}</span>
                    </button>
                  </nav>
                </>
              );
            })()}
              </>
            )}

            {agencies?.find(a => a.id === activeAgencyId)?.name?.toLowerCase().includes('acr') && (
              <>
                {/* ── Business (ACR) ── */}
                <div className={styles.sidebarSectionLabel}>
                  <span className={styles.sidebarSectionTitle}>Business</span>
                </div>
                <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {['manager', 'superadmin'].includes(userProfile?.role) && (
                    <>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('businesses'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'businesses' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Building2 size={15} />
                        <span>Portfolio Business</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('acquiredBusinesses'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'acquiredBusinesses' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Boxes size={15} />
                        <span>General Business</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('valuation'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'valuation' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <TrendingUp size={15} />
                        <span>Valuation</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('bizIntel'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'bizIntel' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Sparkles size={15} />
                        <span>Data Registry</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('investors'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'investors' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Landmark size={15} />
                        <span>Investors</span>
                      </button>
                    </>
                  )}
                  <button
                    className="ig-nav"
                    onClick={() => { setCurrentView('acquisition'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                    style={currentView === 'acquisition' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                  >
                    <Target size={15} />
                    <span>Acquisition</span>
                  </button>
                </nav>
              </>
            )}

            {agencies?.find(a => a.id === activeAgencyId)?.slug === 'i3x-africa' && (
              <>
                {/* ── Partnerships (i3x Africa) ── */}
                <div className={styles.sidebarSectionLabel}>
                  <span className={styles.sidebarSectionTitle}>Partnerships</span>
                </div>
                <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {['manager', 'superadmin'].includes(userProfile?.role) && (
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('partners'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'partners' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <HeartHandshake size={15} />
                      <span>Partners & Sponsors</span>
                    </button>
                  )}
                </nav>
              </>
            )}

            {isImpactFund && (
              <>
                {/* ── ImpactFund ── */}
                <div className={styles.sidebarSectionLabel}>
                  <span className={styles.sidebarSectionTitle}>ImpactFund</span>
                </div>
                {isFundPlainMember ? (
                  // A plain member only sees what's open to everyone and
                  // their own pages — the managers' tabs (money totals,
                  // every member's record, settings) stay out of the nav
                  // entirely rather than just disabled. Four items reads
                  // fine flat, no sub-grouping needed.
                  <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('fundProjects'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'fundProjects' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <Boxes size={15} />
                      <span>Projects</span>
                    </button>
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('fundMyProfile'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'fundMyProfile' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <IdCard size={15} />
                      <span>My Profile</span>
                    </button>
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('fundMyInstallments'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'fundMyInstallments' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <Repeat size={15} />
                      <span>My Instalments</span>
                    </button>
                    <button
                      className="ig-nav"
                      onClick={() => { setCurrentView('fundMyLoans'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                      style={currentView === 'fundMyLoans' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                    >
                      <HandCoins size={15} />
                      <span>Loans</span>
                    </button>
                  </nav>
                ) : (
                  // A manager's nine tabs, grouped so the list scans at a
                  // glance: the money overview first (no sub-label — it's
                  // the natural lead-in right under "ImpactFund"), then
                  // who's involved, then what's actually happening.
                  <>
                    <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundDashboard'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundDashboard' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <LayoutDashboard size={15} />
                        <span>Dashboard</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundAccounts'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundAccounts' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Layers size={15} />
                        <span>Accounts</span>
                      </button>
                    </nav>

                    <div className={styles.sidebarSectionLabel}>
                      <span className={styles.sidebarSectionTitle}>People</span>
                    </div>
                    <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundMembers'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundMembers' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Users size={15} />
                        <span>Members</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundInvestors'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundInvestors' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <HeartHandshake size={15} />
                        <span>Investors</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundDonors'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundDonors' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Gift size={15} />
                        <span>Donors</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundProfile'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundProfile' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <IdCard size={15} />
                        <span>Profile</span>
                      </button>
                      {/* A manager's own dossier — same personal view a plain
                          member gets, just also reachable from the manager
                          nav since "Profile" above is the everyone-roster
                          lookup, not this. */}
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundMyProfile'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundMyProfile' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <CircleUser size={15} />
                        <span>My Profile</span>
                      </button>
                    </nav>

                    <div className={styles.sidebarSectionLabel}>
                      <span className={styles.sidebarSectionTitle}>Activity</span>
                    </div>
                    <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundProjects'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundProjects' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Boxes size={15} />
                        <span>Projects</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundInstallments'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundInstallments' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <Repeat size={15} />
                        <span>Installments</span>
                      </button>
                      <button
                        className="ig-nav"
                        onClick={() => { setCurrentView('fundLoans'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                        style={currentView === 'fundLoans' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
                      >
                        <HandCoins size={15} />
                        <span>Loans</span>
                      </button>
                    </nav>
                  </>
                )}
              </>
            )}

            {!isImpactFund && (
              <>
            {/* ── Personal ── */}
            <div className={styles.sidebarSectionLabel}>
              <span className={styles.sidebarSectionTitle}>Personal</span>
            </div>
            <nav style={{ padding: '0 8px 2px', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <button
                className="ig-nav"
                onClick={() => { openSessionModal(); closeMobileSidebar(); }}
              >
                <Timer size={15} />
                <span>Sessions</span>
                {activeSession?.status === 'active' && (
                  <span className="animate-pulse" style={{ marginLeft: 'auto', width: 7, height: 7, borderRadius: '50%', background: '#4ade80', display: 'inline-block', flexShrink: 0 }} />
                )}
                {activeSession?.status === 'paused' && (
                  <span style={{ marginLeft: 'auto', width: 7, height: 7, borderRadius: '50%', background: '#f59e0b', display: 'inline-block', flexShrink: 0 }} />
                )}
                {activeSession?.status === 'expired' && (
                  <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: '#f87171', background: 'rgba(239,68,68,0.15)', borderRadius: 99, padding: '1px 6px' }}>!</span>
                )}
                {!activeSession && liveTeamCount > 0 && (
                  <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: '#4ade80', background: 'rgba(74,222,128,0.12)', borderRadius: 99, padding: '1px 6px' }}>
                    {liveTeamCount}
                  </span>
                )}
              </button>
              <button
                className="ig-nav"
                onClick={() => { setCurrentView('personalFinance'); if (pathname !== '/') router.push('/'); closeMobileSidebar(); }}
                style={currentView === 'personalFinance' ? { background: 'rgba(48,108,236,0.15)', color: '#7EB3FF' } : {}}
              >
                <PiggyBank size={15} />
                <span>Finance</span>
              </button>
            </nav>

            {/* ── Personal Pages — private notes only the creator can see/edit ── */}
            <div className={styles.sidebarSectionLabel}>
              <span className={styles.sidebarSectionTitle} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Lock size={10} />
                Personal Pages
              </span>
              <button className={styles.sidebarSectionAction} onClick={handleNewPersonalPage} aria-label="New personal page">
                <Plus size={14} />
              </button>
            </div>
            <div className={styles.pageTree} style={{ flex: 'none', overflow: 'visible', marginBottom: 4 }}>
              <PageTree isPersonal />
            </div>

            {/* ── Favorites section (pinned in sidebar) ── */}
            {favoritePages.length > 0 && (
              <>
                <div className={styles.sidebarSectionLabel}>
                  <span className={styles.sidebarSectionTitle}>Favorites</span>
                </div>
                <div className={styles.pageTree} style={{ maxHeight: 160, marginBottom: 4 }}>
                  {favoritePages.map((page) => (
                    <div
                      key={page.id}
                      className={`${styles.pageTreeItem} ${currentPage?.id === page.id ? styles.pageTreeItemActive : ''}`}
                      onClick={() => handleOpenPage(page)}
                    >
                      <span className={styles.pageTreeIcon}>{page.icon || '📄'}</span>
                      <span className={styles.pageTreeTitle}>{page.title || 'Untitled'}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ── Pages section ── */}
            <div className={styles.sidebarSectionLabel}>
              <span className={styles.sidebarSectionTitle} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <NotepadText size={10} />
                Pages
              </span>
              {userProfile?.role !== 'member' && (
                <button className={styles.sidebarSectionAction} onClick={handleNewPage} aria-label="New page">
                  <Plus size={14} />
                </button>
              )}
            </div>

            <div className={styles.pageTree} style={{ flex: 'none', overflow: 'visible' }}>
              <PageTree
                onCopyTo={userProfile?.role !== 'member' ? (page) => setCopyModal({ open: true, page }) : null}
              />
            </div>
              </>
            )}
            </div>

            {/* ── Footer ── */}
            <div style={{
              padding: '8px 8px 12px',
              borderTop: '1px solid rgba(48,108,236,0.15)',
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}>
              {!isImpactFund && userProfile?.role !== 'member' && (
                <button className="ig-nav" onClick={handleNewPage}>
                  <SquarePen size={15} />
                  <span>New page</span>
                </button>
              )}

              {/* Agency Switcher — only shown when user belongs to multiple agencies */}
              {agencies.length > 1 && (
                <div style={{ position: 'relative' }}>
                  <button
                    className="ig-nav"
                    onClick={() => setAgencySwitcherOpen((v) => !v)}
                    style={{ width: '100%' }}
                  >
                    <Building2 size={15} />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                      {agencies.find((a) => a.id === activeAgencyId)?.name || 'Switch Agency'}
                    </span>
                    <ChevronRight size={12} style={{ flexShrink: 0, color: '#3D5A8A', transition: 'transform .2s', transform: agencySwitcherOpen ? 'rotate(90deg)' : 'none' }} />
                  </button>

                  {agencySwitcherOpen && (
                    <div
                      ref={agencyPickerRef}
                      style={{
                        position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, right: 0,
                        background: '#020912', border: '1.5px solid rgba(48,108,236,0.40)',
                        borderRadius: 12, padding: 6,
                        boxShadow: '0 16px 48px rgba(0,0,0,0.8)',
                        zIndex: 9000,
                      }}
                    >
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#4a6fa5', textTransform: 'uppercase', letterSpacing: '.08em', padding: '4px 8px 6px' }}>
                        Your Agencies
                      </div>
                      {agencies.map((agency) => {
                        const isActive = agency.id === activeAgencyId;
                        return (
                          <button
                            key={agency.id}
                            onClick={() => { switchAgency(agency.id); setAgencySwitcherOpen(false); closeMobileSidebar(); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: 10,
                              width: '100%', padding: '8px 10px', borderRadius: 8, border: 'none',
                              background: isActive ? 'rgba(48,108,236,0.20)' : 'none',
                              color: isActive ? '#E2EEFF' : '#C8DEFF',
                              cursor: 'pointer', textAlign: 'left', fontSize: 13, fontWeight: isActive ? 600 : 400,
                              transition: 'background .12s',
                            }}
                            onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'rgba(48,108,236,0.10)'; }}
                            onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'none'; }}
                          >
                            <ImgOrFallback src={agency.logo_url} imgStyle={{ width: 20, height: 20, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                              fallback={<span style={{ width: 20, height: 20, borderRadius: 4, background: 'rgba(48,108,236,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 11 }}>🏢</span>} />
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{agency.name}</span>
                            {isActive && <Check size={13} style={{ color: '#306CEC', flexShrink: 0 }} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {!isImpactFund && (
                <button
                  className="ig-nav"
                  onClick={() => { setTrashSearch(''); setTrashOpen(true); closeMobileSidebar(); }}
                  style={{ position: 'relative' }}
                >
                  <Trash2 size={15} />
                  <span>Trash</span>
                  {archivedPages.length > 0 && (
                    <span style={{
                      marginLeft: 'auto',
                      background: 'rgba(239,68,68,0.18)',
                      color: '#f87171',
                      fontSize: 10,
                      fontWeight: 700,
                      borderRadius: 99,
                      padding: '1px 6px',
                      minWidth: 18,
                      textAlign: 'center',
                    }}>
                      {archivedPages.length}
                    </span>
                  )}
                </button>
              )}

            </div>
          </>
        )}

        {/* Drag handle on the right edge — desktop only (phones use the drawer). */}
        {sidebarOpen && !isMobile && (
          <div
            className={`${styles.sidebarResizer} ${resizing ? styles.sidebarResizerActive : ''}`}
            role="separator" aria-orientation="vertical" aria-label="Resize sidebar"
            aria-valuemin={SIDEBAR_WIDTH.min} aria-valuemax={SIDEBAR_WIDTH.max} aria-valuenow={sidebarWidth}
            tabIndex={0}
            title="Drag to resize · double-click to reset"
            onPointerDown={startResize}
            onDoubleClick={resetSidebarWidth}
            onKeyDown={onResizeKey}
          />
        )}
      </aside>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className={styles.sidebarOverlay} onClick={toggleSidebar} />
      )}

      {/* Copy to workspace Modal */}
      <Modal
        isOpen={copyModal.open}
        onClose={() => setCopyModal({ open: false, page: null })}
        title={`Copy "${copyModal.page?.title || 'Page'}" to…`}
        maxWidth="420px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {allWorkspaces.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
              No other workspaces available
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxHeight: 280, overflowY: 'auto' }}>
              {allWorkspaces.map((w) => {
                const checked = selectedWorkspaces.includes(w.id);
                return (
                  <label
                    key={w.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 'var(--space-3)',
                      padding: 'var(--space-2) var(--space-3)',
                      borderRadius: 'var(--radius-md)',
                      background: checked ? 'rgba(48,108,236,0.12)' : 'var(--color-bg-secondary)',
                      border: `1px solid ${checked ? 'rgba(48,108,236,0.4)' : 'var(--color-border)'}`,
                      cursor: 'pointer', transition: '.15s',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedWorkspaces((prev) =>
                          prev.includes(w.id) ? prev.filter((id) => id !== w.id) : [...prev, w.id]
                        )
                      }
                      style={{ accentColor: '#306CEC', width: 15, height: 15, flexShrink: 0 }}
                    />
                    <span style={{ fontSize: 16 }}>{w.icon ?? '🏢'}</span>
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-primary)', fontWeight: 500 }}>
                      {w.name}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {copyResult && (
            <div style={{
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              background: copyResult === 'success' ? 'rgba(22,163,74,0.12)' : 'rgba(239,68,68,0.12)',
              color: copyResult === 'success' ? '#4ade80' : '#f87171',
              fontSize: 'var(--text-sm)', textAlign: 'center',
            }}>
              {copyResult === 'success' ? '✓ Copied successfully' : `⚠ ${copyResult}`}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
            <button
              onClick={() => setCopyModal({ open: false, page: null })}
              style={{ padding: '7px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 'var(--text-sm)' }}
            >
              Cancel
            </button>
            <button
              onClick={handleCopyToWorkspaces}
              disabled={selectedWorkspaces.length === 0 || copying}
              style={{
                padding: '7px 16px', borderRadius: 'var(--radius-md)', border: 'none',
                background: selectedWorkspaces.length === 0 || copying ? 'rgba(48,108,236,0.4)' : '#306CEC',
                color: '#fff', cursor: selectedWorkspaces.length === 0 || copying ? 'not-allowed' : 'pointer',
                fontSize: 'var(--text-sm)', fontWeight: 600,
              }}
            >
              {copying ? 'Copying…' : `Copy to ${selectedWorkspaces.length || ''} workspace${selectedWorkspaces.length !== 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Trash Modal */}
      <Modal isOpen={trashOpen} onClose={() => setTrashOpen(false)} title="Trash" maxWidth="500px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {/* Search bar */}
          {archivedPages.length > 0 && (
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
              <input
                value={trashSearch}
                onChange={(e) => setTrashSearch(e.target.value)}
                placeholder="Search deleted pages…"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  padding: '7px 28px 7px 30px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text-primary)',
                  fontSize: 'var(--text-sm)',
                  outline: 'none',
                }}
              />
              {trashSearch && (
                <button onClick={() => setTrashSearch('')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 2, display: 'flex' }}>
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          {/* Page list */}
          <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(() => {
              const filtered = archivedPages.filter((p) =>
                !trashSearch || (p.title || 'Untitled').toLowerCase().includes(trashSearch.toLowerCase())
              );
              if (archivedPages.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                    <Trash2 size={28} style={{ margin: '0 auto 10px', opacity: 0.3, display: 'block' }} />
                    Trash is empty
                  </div>
                );
              }
              if (filtered.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                    No pages match &ldquo;{trashSearch}&rdquo;
                  </div>
                );
              }
              return filtered.map((page) => (
                <div
                  key={page.id}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--color-bg-secondary)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                    <span style={{ fontSize: 16, flexShrink: 0 }}>{page.icon || '📄'}</span>
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {page.title || 'Untitled'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      onClick={() => restorePage(page.id)}
                      title="Restore page"
                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 9px', fontSize: 11, background: 'rgba(48,108,236,0.12)', color: '#7EB3FF', border: '1px solid rgba(48,108,236,0.25)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontWeight: 500 }}
                    >
                      <RotateCcw size={11} />
                      Restore
                    </button>
                    <button
                      onClick={() => permanentlyDeletePage(page.id)}
                      title="Delete permanently"
                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 9px', fontSize: 11, background: 'rgba(239,68,68,0.10)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontWeight: 500 }}
                    >
                      <X size={11} />
                      Delete
                    </button>
                  </div>
                </div>
              ));
            })()}
          </div>

          {/* Empty Trash footer */}
          {archivedPages.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTop: '1px solid var(--color-border)' }}>
              <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                {archivedPages.length} item{archivedPages.length !== 1 ? 's' : ''} in trash
              </span>
              <button
                onClick={() => { emptyTrash(); }}
                style={{ padding: '5px 12px', fontSize: 11, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.22)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontWeight: 600 }}
              >
                Empty Trash
              </button>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
