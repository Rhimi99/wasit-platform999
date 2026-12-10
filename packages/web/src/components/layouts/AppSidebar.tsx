import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '@/lib/i18n-context';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart';
import type { Feature } from '@/lib/rbac';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Brand } from '@/components/brand/Brand';
import { AxisMark } from '@/components/brand/AxisMark';
import { NotificationsBell } from '@/components/layouts/NotificationsBell';
import { CookieSettingsLink } from '@/components/CookieConsent';

export interface NavItem {
  to: string;
  key: string;
  icon: string;
  feature?: Feature;
}

function baseNav(roleKey: string): NavItem[] {
  const common: NavItem[] = [
    { to: '/dashboard', key: 'dashboard.overview', icon: '📊' },
    { to: '/dashboard/orders', key: 'dashboard.orders', icon: '🧾' },
    { to: '/dashboard/comparison', key: 'dashboard.priceComparison', icon: '⚖️' },
    { to: '/dashboard/library', key: 'library.favorites', icon: '⭐', feature: 'library' },
    { to: '/dashboard/messages', key: 'dashboard.messages', icon: '💬' },
    { to: '/dashboard/security', key: 'dashboard.security', icon: '🔐' },
    { to: '/dashboard/legal', key: 'legal.navAcceptance', icon: '📜' },
    { to: '/dashboard/settings', key: 'dashboard.settings', icon: '⚙️' },
  ];

  switch (roleKey) {
    case 'MERCHANT':
      return [
        { to: '/dashboard', key: 'dashboard.overview', icon: '📊' },
        { to: '/dashboard/rfq-inbox', key: 'dashboard.rfqInbox', icon: '📨', feature: 'rfq.sell' },
        { to: '/dashboard/products', key: 'dashboard.products', icon: '📦' },
        { to: '/dashboard/products/new', key: 'nav.products', icon: '➕' },
        { to: '/dashboard/inventory', key: 'dashboard.inventory', icon: '🗃️' },
        { to: '/dashboard/comparison', key: 'dashboard.priceComparison', icon: '⚖️' },
        { to: '/dashboard/orders', key: 'dashboard.orders', icon: '🧾' },
        { to: '/dashboard/analytics', key: 'dashboard.analytics', icon: '📈' },
        { to: '/dashboard/ads', key: 'dashboard.ads', icon: '📣', feature: 'ads.manage' },
        { to: '/dashboard/ai', key: 'dashboard.ai', icon: '🤖', feature: 'ai.use' },
        { to: '/dashboard/video-studio', key: 'studio.title', icon: '🎬', feature: 'media.use' },
        { to: '/dashboard/agent-video', key: 'agentVideo.nav', icon: '🎥', feature: 'ai.use' },
        { to: '/dashboard/partners', key: 'partners.nav', icon: '🤝', feature: 'ai.use' },
        { to: '/dashboard/customers', key: 'dashboard.customers', icon: '👥' },
        { to: '/dashboard/my-suppliers', key: 'directory.mySuppliersTitle', icon: '🛒' },
        { to: '/dashboard/suppliers', key: 'dashboard.suppliers', icon: '🏭' },
        { to: '/dashboard/library', key: 'library.favorites', icon: '⭐', feature: 'library' },
        { to: '/dashboard/trust', key: 'dashboard.trust', icon: '🛡️' },
        { to: '/dashboard/entity', key: 'dashboard.entity', icon: '🏢' },
        { to: '/dashboard/verification', key: 'dashboard.verification', icon: '✅' },
        { to: '/dashboard/disputes', key: 'dashboard.disputes', icon: '⚖️' },
        { to: '/dashboard/messages', key: 'dashboard.messages', icon: '💬' },
        { to: '/dashboard/security', key: 'dashboard.security', icon: '🔐' },
        { to: '/dashboard/legal', key: 'legal.navAcceptance', icon: '📜' },
    { to: '/dashboard/settings', key: 'dashboard.settings', icon: '⚙️' },
      ];
    case 'COMPANY':
      return [
        { to: '/dashboard', key: 'dashboard.overview', icon: '📊' },
        { to: '/dashboard/rfqs', key: 'dashboard.rfqs', icon: '📋', feature: 'rfq.buy' },
        { to: '/dashboard/rfq-inbox', key: 'dashboard.rfqInbox', icon: '📨', feature: 'rfq.sell' },
        { to: '/dashboard/products', key: 'dashboard.products', icon: '📦' },
        { to: '/dashboard/products/new', key: 'nav.products', icon: '➕' },
        { to: '/dashboard/inventory', key: 'dashboard.inventory', icon: '🗃️' },
        { to: '/dashboard/comparison', key: 'dashboard.priceComparison', icon: '⚖️' },
        { to: '/dashboard/orders', key: 'dashboard.orders', icon: '🧾' },
        { to: '/dashboard/analytics', key: 'dashboard.analytics', icon: '📈' },
        { to: '/dashboard/ads', key: 'dashboard.ads', icon: '📣', feature: 'ads.manage' },
        { to: '/dashboard/ai', key: 'dashboard.ai', icon: '🤖', feature: 'ai.use' },
        { to: '/dashboard/video-studio', key: 'studio.title', icon: '🎬', feature: 'media.use' },
        { to: '/dashboard/agent-video', key: 'agentVideo.nav', icon: '🎥', feature: 'ai.use' },
        { to: '/dashboard/partners', key: 'partners.nav', icon: '🤝', feature: 'ai.use' },
        { to: '/dashboard/my-suppliers', key: 'directory.mySuppliersTitle', icon: '🛒' },
        { to: '/dashboard/buyers', key: 'dashboard.buyers', icon: '🤝' },
        { to: '/dashboard/suppliers', key: 'dashboard.suppliers', icon: '🏭' },
        { to: '/dashboard/library', key: 'library.favorites', icon: '⭐', feature: 'library' },
        { to: '/dashboard/trust', key: 'dashboard.trust', icon: '🛡️' },
        { to: '/dashboard/entity', key: 'dashboard.entity', icon: '🏢' },
        { to: '/dashboard/verification', key: 'dashboard.verification', icon: '✅' },
        { to: '/dashboard/disputes', key: 'dashboard.disputes', icon: '⚖️' },
        { to: '/dashboard/messages', key: 'dashboard.messages', icon: '💬' },
        { to: '/dashboard/security', key: 'dashboard.security', icon: '🔐' },
        { to: '/dashboard/legal', key: 'legal.navAcceptance', icon: '📜' },
    { to: '/dashboard/settings', key: 'dashboard.settings', icon: '⚙️' },
      ];
    case 'SUPPLIER':
      return [
        { to: '/dashboard', key: 'dashboard.overview', icon: '📊' },
        { to: '/dashboard/products', key: 'dashboard.products', icon: '📦' },
        { to: '/dashboard/products/new', key: 'nav.products', icon: '➕' },
        { to: '/dashboard/inventory', key: 'dashboard.inventory', icon: '🗃️' },
        { to: '/dashboard/comparison', key: 'dashboard.priceComparison', icon: '⚖️' },
        { to: '/dashboard/orders', key: 'dashboard.orders', icon: '🧾' },
        { to: '/dashboard/sales', key: 'dashboard.sales', icon: '💰' },
        { to: '/dashboard/analytics', key: 'dashboard.analytics', icon: '📈' },
        { to: '/dashboard/ads', key: 'dashboard.ads', icon: '📣', feature: 'ads.manage' },
        { to: '/dashboard/ai', key: 'dashboard.ai', icon: '🤖', feature: 'ai.use' },
        { to: '/dashboard/video-studio', key: 'studio.title', icon: '🎬', feature: 'media.use' },
        { to: '/dashboard/agent-video', key: 'agentVideo.nav', icon: '🎥', feature: 'ai.use' },
        { to: '/dashboard/partners', key: 'partners.nav', icon: '🤝', feature: 'ai.use' },
        { to: '/dashboard/buyers', key: 'dashboard.buyers', icon: '🤝' },
        { to: '/dashboard/rfq-inbox', key: 'dashboard.rfqInbox', icon: '📨', feature: 'rfq.sell' },
        { to: '/dashboard/my-merchants', key: 'directory.myMerchantsTitle', icon: '🛒' },
        { to: '/dashboard/merchants-list', key: 'dashboard.merchants', icon: '🏪' },
        { to: '/dashboard/library', key: 'library.favorites', icon: '⭐', feature: 'library' },
        { to: '/dashboard/trust', key: 'dashboard.trust', icon: '🛡️' },
        { to: '/dashboard/entity', key: 'dashboard.entity', icon: '🏢' },
        { to: '/dashboard/verification', key: 'dashboard.verification', icon: '✅' },
        { to: '/dashboard/disputes', key: 'dashboard.disputes', icon: '⚖️' },
        { to: '/dashboard/messages', key: 'dashboard.messages', icon: '💬' },
        { to: '/dashboard/security', key: 'dashboard.security', icon: '🔐' },
        { to: '/dashboard/legal', key: 'legal.navAcceptance', icon: '📜' },
    { to: '/dashboard/settings', key: 'dashboard.settings', icon: '⚙️' },
      ];
    default:
      return common;
  }
}

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', key: 'admin.title', icon: '🖥️' },
  { to: '/admin/analytics', key: 'admin.analytics', icon: '📊' },
  { to: '/admin/reports', key: 'admin.reports', icon: '📄' },
  { to: '/admin/users', key: 'admin.users', icon: '👥' },
  { to: '/admin/staff', key: 'admin.staff', icon: '🧑‍💼', feature: 'admin.staff' },
  { to: '/admin/entities', key: 'admin.entities.nav', icon: '🏢' },
  { to: '/admin/categories', key: 'admin.categories.nav', icon: '🗂️' },
  { to: '/admin/products', key: 'admin.products', icon: '📦' },
  { to: '/admin/orders', key: 'admin.orders', icon: '🧾' },
  { to: '/admin/transactions', key: 'admin.transactions', icon: '💳' },
  { to: '/admin/ledger', key: 'admin.ledger', icon: '📒' },
  { to: '/admin/finance', key: 'admin.financeDesk', icon: '💰' },
  { to: '/admin/verification', key: 'admin.verification', icon: '✅' },
  { to: '/admin/trust', key: 'admin.trust', icon: '🛡️' },
  { to: '/admin/risk', key: 'admin.risk', icon: '⚠️' },
  { to: '/admin/disputes', key: 'admin.disputes', icon: '⚖️' },
  { to: '/admin/policies', key: 'admin.policies', icon: '📜' },
  { to: '/admin/markets', key: 'admin.markets', icon: '🌍' },
  { to: '/admin/market-entry', key: 'marketEntry.title', icon: '🧮' },
  { to: '/admin/market-economics', key: 'econ.title', icon: '📈' },
  { to: '/admin/pilot', key: 'pilot.title', icon: '🧪' },
  { to: '/admin/pilot/center', key: 'pilotCenter.nav', icon: '🎛️' },
  { to: '/admin/ads', key: 'admin.ads', icon: '📣' },
  { to: '/admin/subscriptions', key: 'admin.subscriptions', icon: '🔁' },
  { to: '/admin/gm', key: 'admin.gmCommandCenter', icon: '🎛️' },
  { to: '/admin/security', key: 'admin.securityCenter', icon: '🛡️' },
  { to: '/admin/security/recovery', key: 'admin.emergencyRecovery', icon: '🚨' },
  { to: '/admin/ai', key: 'admin.aiGovernance', icon: '🤖' },
  { to: '/admin/observability', key: 'admin.observability', icon: '📈' },
  { to: '/admin/monitoring', key: 'admin.monitoring', icon: '🛰️' },
  { to: '/admin/privacy', key: 'admin.privacy', icon: '🔒' },
  { to: '/admin/audit', key: 'admin.audit', icon: '🔎' },
];

export function AppSidebar({ onNavigate }: { onNavigate?: () => void } = {}) {
  const { t } = useI18n();
  const { user, role, can, logout } = useAuth();
  const navigate = useNavigate();

  const items = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
    ? [...ADMIN_NAV, ...baseNav(role)]
    : baseNav(role);

  const visible = items.filter((i) => !i.feature || can(i.feature));

  const handleLogout = async () => {
    // Leave the dashboard before the session clears. react-router 7 runs
    // navigation inside a transition, so clearing auth first lets RequireAuth
    // render its /login redirect and win the race against this navigate.
    navigate('/', { replace: true, flushSync: true });
    await logout();
  };

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-e border-slate-200 bg-white">
      <div className="flex items-center justify-center border-b border-slate-100 px-3 py-3">
        <Brand compact />
      </div>
      <div className="px-4 py-4 text-center">
        <p className="text-xs font-medium text-slate-400">{t(`role.${role}`)}</p>
        <p className="truncate text-sm font-semibold text-slate-700">{user?.email}</p>
      </div>
      <nav className="flex-1 space-y-1 px-2">
        {visible.map((i) => (
          <Link
            key={i.to}
            to={i.to}
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-wasit-50 hover:text-wasit-700"
          >
            <span className="text-base" aria-hidden>{i.icon}</span>
            {t(i.key)}
          </Link>
        ))}
      </nav>
      <div className="space-y-1 border-t border-slate-100 p-2">
        <Link
          to="/"
          onClick={onNavigate}
          className="block rounded-md px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-50"
        >
          🏠 {t('nav.home')}
        </Link>
        <CookieSettingsLink className="block w-full rounded-md px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-50" />
        <button onClick={handleLogout} className="block w-full rounded-md px-3 py-2 text-start text-sm font-medium text-red-600 hover:bg-red-50">
          🚪 {t('nav.logout')}
        </button>
      </div>
    </aside>
  );
}

export function TopHeader({ onOpenNav }: { onOpenNav?: () => void } = {}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { count: cartCount } = useCart();
  return (
    <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
      <div className="flex min-w-0 items-center gap-3">
        {/* Below `lg` the sidebar is a drawer, so the header owns the only way in. */}
        <button
          type="button"
          onClick={onOpenNav}
          aria-label={t('nav.openMenu')}
          data-testid="dashboard-nav-toggle"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 lg:hidden"
        >
          <span aria-hidden className="text-lg">☰</span>
        </button>
        {/* The mark alone: the sidebar already carries the full lockup, and the
            compact header has no room for the wordmark on phones. */}
        <AxisMark size={28} title="" className="h-7 w-7 shrink-0 lg:hidden" />
        <span className="truncate text-sm font-semibold text-slate-700">{user?.email}</span>
      </div>
      <div className="flex items-center gap-3">
        <Link
          to="/cart"
          className="relative flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-slate-600 hover:text-wasit-700"
          aria-label={t('cart.title')}
          data-testid="cart-link"
        >
          <span aria-hidden className="text-lg">🛒</span>
          {cartCount > 0 && (
            <span
              className="absolute -top-1 end-0 min-w-[18px] rounded-full bg-wasit-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white"
              data-testid="cart-badge"
            >
              {cartCount}
            </span>
          )}
        </Link>
        <NotificationsBell />
        <LanguageSwitcher />
      </div>
    </header>
  );
}