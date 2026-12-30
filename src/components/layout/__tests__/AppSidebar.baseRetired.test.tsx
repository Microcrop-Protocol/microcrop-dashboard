/**
 * NO MONEY SURFACE IN EITHER NAV, AT ANY FLAG SETTING.
 *
 * The platform nav carried a Treasury entry that read Base's PlatformTreasury contract, hidden
 * behind VITE_BASE_SETTLEMENT_ENABLED. The org nav carried Payouts and Reserve. None of them
 * appears in the blueprint's list of what either dashboard must answer (§7.1, §7.3), and none
 * describes anything MicroCrop does: it holds no treasury, no insurer reserve, and originates no
 * farmer payout (§4.1).
 *
 * This file used to assert that Treasury appeared when the Base switch was on. That is the
 * assertion this change deletes: the entry is gone unconditionally, so the switch is no longer
 * the thing standing between a partner and a page about money MicroCrop does not move.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ role: 'PLATFORM_ADMIN' }));

vi.mock('@/lib/api', () => ({
  api: {
    getCatalogue: vi.fn().mockResolvedValue({ markets: [] }),
    getMyOrganization: vi.fn().mockResolvedValue(null),
    getMyCapabilities: vi.fn().mockResolvedValue({ capabilities: [] }),
    getMyPermissions: vi.fn(async () => ({ role: mocks.role, permissions: ['*'] })),
  },
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector?: (s: unknown) => unknown) => {
    const state = {
      user: { id: 'u1', role: mocks.role, organizationId: mocks.role === 'PLATFORM_ADMIN' ? null : 'org-1' },
      isPlatformAdmin: () => mocks.role === 'PLATFORM_ADMIN',
    };
    return selector ? selector(state) : state;
  },
}));

import { AppSidebar } from '../AppSidebar';

function renderSidebar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AppSidebar isOpen onClose={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('platform nav', () => {
  it.each([['', 'retired'], ['true', 'switched on']])(
    'has no Treasury entry with VITE_BASE_SETTLEMENT_ENABLED=%s (Base %s)',
    (flag) => {
      mocks.role = 'PLATFORM_ADMIN';
      vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', flag);
      renderSidebar();

      // The nav still renders — this is an absence, not a broken component.
      expect(screen.getByText('Organizations')).toBeInTheDocument();
      expect(screen.queryByText('Treasury')).not.toBeInTheDocument();
    },
  );
});

describe('org nav', () => {
  it.each([['', 'retired'], ['true', 'switched on']])(
    'has no Payouts or Reserve entry with VITE_BASE_SETTLEMENT_ENABLED=%s (Base %s)',
    async (flag) => {
      mocks.role = 'ORG_ADMIN';
      vi.stubEnv('VITE_BASE_SETTLEMENT_ENABLED', flag);
      renderSidebar();

      expect(await screen.findByText('Policies')).toBeInTheDocument();
      expect(screen.queryByText('Payouts')).not.toBeInTheDocument();
      expect(screen.queryByText('Reserve')).not.toBeInTheDocument();
    },
  );
});
