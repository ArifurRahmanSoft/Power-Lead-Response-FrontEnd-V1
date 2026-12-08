import { PERMISSIONS } from './core/models/auth.models';
import { routes } from './app.routes';

describe('customer routes', () => {
  const customerRoutes = routes.find((route) => route.path === '')?.children ?? [];

  it('guards customer create and edit with finalized permissions and unsaved-change protection', () => {
    const create = customerRoutes.find((route) => route.path === 'customers/new');
    const edit = customerRoutes.find((route) => route.path === 'customers/:id/edit');

    expect(create?.data?.['requiredPermissions']).toEqual([PERMISSIONS.customersCreate]);
    expect(create?.canActivate).toHaveLength(1);
    expect(create?.canDeactivate).toHaveLength(1);
    expect(edit?.data?.['requiredPermissions']).toEqual([
      PERMISSIONS.customersView,
      PERMISSIONS.customersUpdate,
    ]);
    expect(edit?.canActivate).toHaveLength(1);
    expect(edit?.canDeactivate).toHaveLength(1);
  });

  it('guards integration settings with the backend view permission', () => {
    const settings = customerRoutes.find((route) => route.path === 'settings');
    const integrations = settings?.children?.find((route) => route.path === 'integrations');

    expect(settings?.data?.['requiredPermissions']).toContain(PERMISSIONS.settingsIntegrationsView);
    expect(integrations?.data?.['requiredPermissions']).toEqual([
      PERMISSIONS.settingsIntegrationsView,
    ]);
    expect(integrations?.canActivate).toHaveLength(1);
  });

  it('guards service configuration with services view permission', () => {
    const serviceRoute = customerRoutes.find((route) => route.path === 'configure/services');

    expect(serviceRoute?.data?.['requiredPermissions']).toEqual([PERMISSIONS.servicesView]);
    expect(serviceRoute?.canActivate).toHaveLength(1);
  });

  it('guards Follow-ups with the finalized view permission', () => {
    const followUps = customerRoutes.find((route) => route.path === 'follow-ups');

    expect(followUps?.data?.['requiredPermissions']).toEqual([PERMISSIONS.leadsView]);
    expect(followUps?.canActivate).toHaveLength(1);
    expect(followUps?.loadComponent).toBeTypeOf('function');
  });

  it('guards Bookings with the backend catalog view permission', () => {
    const bookings = customerRoutes.find((route) => route.path === 'bookings');

    expect(bookings?.data?.['requiredPermissions']).toEqual([PERMISSIONS.leadsView]);
    expect(bookings?.canActivate).toHaveLength(1);
    expect(bookings?.loadComponent).toBeTypeOf('function');
  });

  it('uses the exact Dashboard and Reports permission contracts', () => {
    const dashboard = customerRoutes.find((route) => route.path === 'overview');
    const reports = customerRoutes.find((route) => route.path === 'reports/:report');

    expect(dashboard?.data?.['requiredPermissions']).toEqual([PERMISSIONS.leadsView]);
    expect(dashboard?.data?.['requiredAnyPermissions']).toEqual([
      PERMISSIONS.dashboardRead,
      PERMISSIONS.overviewView,
    ]);
    expect(reports?.data?.['requiredPermissions']).toEqual([
      PERMISSIONS.reportsView,
      PERMISSIONS.leadsView,
    ]);
    expect(dashboard?.loadComponent).toBeTypeOf('function');
    expect(reports?.loadComponent).toBeTypeOf('function');
  });

  it('uses Patients as the canonical clinic routes while preserving Customer bookmarks', () => {
    const patients = customerRoutes.find((route) => route.path === 'patients');
    const patientDetail = customerRoutes.find((route) => route.path === 'patients/:id');
    const legacyCustomers = customerRoutes.find((route) => route.path === 'customers');
    const legacyCustomerDetail = customerRoutes.find((route) => route.path === 'customers/:id');

    expect(patients?.data?.['requiredPermissions']).toEqual([PERMISSIONS.customersView]);
    expect(patientDetail?.data?.['requiredPermissions']).toEqual([PERMISSIONS.customersView]);
    expect(patients?.loadComponent).toBeTypeOf('function');
    expect(legacyCustomers?.loadComponent).toBeTypeOf('function');
    expect(legacyCustomerDetail?.loadComponent).toBeTypeOf('function');
  });
});
