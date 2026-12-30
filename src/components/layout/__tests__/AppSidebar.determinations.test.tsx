/**
 * THE PRODUCT MICROCROP SELLS HAS A NAV ENTRY.
 *
 * /org/determinations and /org/determinations/:id have existed, routed and gated on
 * `determination:read`, with no way to reach them but typing the URL. So the Determination
 * plan's one deliverable — the signed record a Tier 1 partner settles its farmer against — was
 * the only thing the org sidebar did not mention, while Payouts (which MicroCrop does not make
 * on Stellar at all) was listed.
 *
 * These pin the entry, the permission gate on it, and its place in the order.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ role: 'ORG_ADMIN', permissions: ['*'] as string[] }));

vi.mock('@/lib/api', () => ({
  api: {
    getCatalogue: vi.fn().mockResolvedValue({ markets: [] }),
    getMyOrganization: vi.fn().mockResolvedValue(null),
    getMyCapabilities: vi.fn().mockResolvedValue({ capabilities: [] }),
    // mockImplementation, not mockResolvedValue: the latter captures the array ONCE, when the
    // factory runs, so per-test mutation of `mocks.permissions` would never be seen.
    getMyPermissions: vi.fn(async () => ({ role: mocks.role, permissions: mocks.permissions })),
  },
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector?: (s: unknown) => unknown) => {
    const state = {
      user: { id: 'u1', role: mocks.role, organizationId: 'org-1' },
      isPlatformAdmin: () => false,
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

describe('org nav: Determinations', () => {
  it('is listed, and links to the page that already existed', async () => {
    mocks.role = 'ORG_ADMIN';
    mocks.permissions = ['*'];
    renderSidebar();

    const link = await screen.findByText('Determinations');
    expect(link.closest('a')).toHaveAttribute('href', '/org/determinations');
  });

  it('sits directly after Policies — for a Tier 1 partner the determination IS the product', async () => {
    mocks.role = 'ORG_ADMIN';
    mocks.permissions = ['*'];
    renderSidebar();

    await screen.findByText('Determinations');
    const titles = screen.getAllByRole('link').map((a) => a.textContent?.trim());
    expect(titles.indexOf('Determinations')).toBe(titles.indexOf('Policies') + 1);
  });

  it('is hidden from a principal without determination:read', async () => {
    // A non-admin role, because usePermissions falls back to grantsForRole() until the
    // /me/permissions call lands and ORG_ADMIN's fallback is '*' — which would show the entry
    // for a frame regardless of the response under test.
    mocks.role = 'ORG_FIELD_AGENT';
    mocks.permissions = ['dashboard:read', 'policy:read'];
    renderSidebar();

    await screen.findByText('Policies');
    // waitFor, because usePermissions serves a role-derived fallback until /me/permissions
    // lands; the assertion is about the answer, not the first frame.
    await waitFor(() => expect(screen.queryByText('Determinations')).not.toBeInTheDocument());
    // Policies, which this principal DOES hold, is still there — so the entry went away
    // because of its gate and not because the whole nav failed to render.
    expect(screen.getByText('Policies')).toBeInTheDocument();
  });

  it('is shown to a principal holding exactly determination:read', async () => {
    mocks.role = 'ORG_FIELD_AGENT';
    mocks.permissions = ['determination:read'];
    renderSidebar();

    expect(await screen.findByText('Determinations')).toBeInTheDocument();
  });
});
