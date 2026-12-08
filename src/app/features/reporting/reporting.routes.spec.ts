import { RenderMode } from '@angular/ssr';

import { serverRoutes } from '../../app.routes.server';
import { routes } from '../../app.routes';
import { PERMISSIONS } from '../../core/models/auth.models';

describe('reporting routes', () => {
  const children = routes.find((route) => route.path === '')?.children ?? [];

  it('registers Dashboard and Reports with exact effective permissions', () => {
    const dashboard = children.find((route) => route.path === 'overview');
    const reports = children.find((route) => route.path === 'reports/:report');

    expect(dashboard?.data?.['requiredPermissions']).toEqual([PERMISSIONS.leadsView]);
    expect(dashboard?.data?.['requiredAnyPermissions']).toEqual([
      PERMISSIONS.dashboardRead,
      PERMISSIONS.overviewView,
    ]);
    expect(reports?.data?.['requiredPermissions']).toEqual([
      PERMISSIONS.reportsView,
      PERMISSIONS.leadsView,
    ]);
  });

  it('keeps authenticated data routes out of static prerendering', () => {
    expect(serverRoutes.find((route) => route.path === 'overview')?.renderMode).toBe(
      RenderMode.Client,
    );
    expect(serverRoutes.find((route) => route.path === 'reports/**')?.renderMode).toBe(
      RenderMode.Client,
    );
  });
});
