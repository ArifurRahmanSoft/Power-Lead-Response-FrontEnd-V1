import { PERMISSIONS } from '../../core/models/auth.models';
import { routes } from '../../app.routes';
import { serverRoutes } from '../../app.routes.server';

describe('lead routes', () => {
  const workspace = routes.find((route) => route.path === '');
  const children = workspace?.children || [];

  it('declares every static Lead route before the dynamic lead route', () => {
    const paths = children.map((route) => route.path);
    expect(paths.indexOf('leads/all')).toBeLessThan(paths.indexOf('leads/:id'));
    expect(paths.indexOf('leads/communications')).toBeLessThan(paths.indexOf('leads/:id'));
    expect(paths.indexOf('leads/new')).toBeLessThan(paths.indexOf('leads/:id'));
    expect(paths.indexOf('leads/import')).toBeLessThan(paths.indexOf('leads/:id'));
    expect(paths.indexOf('leads/:id/edit')).toBeLessThan(paths.indexOf('leads/:id'));
  });

  it('classifies direct Communication requests before the dynamic Lead ID server route', () => {
    const paths = serverRoutes.map((route) => route.path);
    expect(paths.indexOf('leads/all')).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf('leads/all')).toBeLessThan(paths.indexOf('leads/:id'));
    expect(paths.indexOf('leads/communications')).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf('leads/communications')).toBeLessThan(paths.indexOf('leads/:id'));
  });

  it('uses Lead menu access for entry screens and action permissions for protected operations', () => {
    const permissionFor = (path: string): unknown =>
      children.find((route) => route.path === path)?.data?.['requiredPermissions'];
    expect(permissionFor('leads')).toEqual([PERMISSIONS.leadsView]);
    expect(permissionFor('leads/all')).toEqual([PERMISSIONS.leadsView]);
    expect(permissionFor('leads/communications')).toEqual([PERMISSIONS.leadsView]);
    expect(permissionFor('leads/new')).toEqual([PERMISSIONS.leadsCreate, PERMISSIONS.leadsAssign]);
    expect(permissionFor('leads/import')).toEqual([PERMISSIONS.leadsImport]);
    expect(permissionFor('leads/:id/edit')).toEqual([PERMISSIONS.leadsUpdate]);
    expect(permissionFor('leads/:id')).toEqual([PERMISSIONS.leadsView]);
  });

  it('lazy-loads the static All Leads page for direct client navigation', async () => {
    const allLeads = children.find((route) => route.path === 'leads/all');
    expect(allLeads?.loadComponent).toBeTypeOf('function');
    const component = await allLeads!.loadComponent!();
    expect(component).toBeTypeOf('function');
  });
});
