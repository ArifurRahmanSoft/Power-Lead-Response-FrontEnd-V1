import { availableMenuItems, availableSettingsMenuItems } from './menu.config';
import { PermissionKey, PERMISSIONS, WorkspaceRole } from '../models/auth.models';

const allPermissions = Object.values(PERMISSIONS) as PermissionKey[];

describe('workspace menu policy', () => {
  it('shows every configured screen to an owner with full permissions', () => {
    expect(availableMenuItems('owner', allPermissions).map((item) => item.label)).toEqual([
      'Overview',
      'Reports',
      'Add Lead',
      'Follow-ups',
      'Bookings',
      'Patients',
      'All Leads',
      'Tasks',
      'Workflows',
      'Audits',
      'Templates',
      'Messages',
      'Mail',
      'Configure',
      'Settings',
    ]);
  });

  it('shows an operator settings only when that permission is delegated', () => {
    const base: PermissionKey[] = [
      PERMISSIONS.overviewView,
      PERMISSIONS.leadsView,
      PERMISSIONS.workflowsView,
      PERMISSIONS.auditsView,
      PERMISSIONS.templatesView,
    ];
    expect(availableMenuItems('operator', base).some((item) => item.path === '/settings')).toBe(
      false,
    );
    expect(
      availableMenuItems('operator', [...base, PERMISSIONS.settingsRolesView]).some(
        (item) => item.path === '/settings',
      ),
    ).toBe(true);
  });

  it('limits staff navigation to authorized screens while preserving the Lead destination', () => {
    const items = availableMenuItems('staff', [
      PERMISSIONS.overviewView,
      PERMISSIONS.leadsView,
      PERMISSIONS.customersView,
    ]);
    expect(items.map((item) => item.path)).toEqual([
      '/overview',
      '/leads',
      '/follow-ups',
      '/bookings',
      '/patients',
      '/leads/all',
      '/tasks',
    ]);
    expect(items[1]).toEqual(
      expect.objectContaining({
        label: 'Add Lead',
        path: '/leads',
        requiredPermissions: [PERMISSIONS.leadsView],
      }),
    );
    expect(items[6].children?.map((item) => item.path)).toEqual([
      '/tasks/my',
      '/tasks/today',
      '/tasks/overdue',
    ]);
  });

  it('shows readonly users only read screens returned by the backend', () => {
    const permissions: PermissionKey[] = [
      PERMISSIONS.overviewView,
      PERMISSIONS.leadsView,
      PERMISSIONS.customersView,
      PERMISSIONS.templatesView,
      PERMISSIONS.workflowsView,
      PERMISSIONS.auditsView,
    ];
    expect(availableMenuItems('readonly', permissions).map((item) => item.path)).toEqual([
      '/overview',
      '/leads',
      '/follow-ups',
      '/bookings',
      '/patients',
      '/leads/all',
      '/tasks',
      '/workflows',
      '/audits',
      '/templates',
    ]);
  });

  it('shows only settings submenus allowed by effective permissions', () => {
    expect(
      availableSettingsMenuItems([
        PERMISSIONS.settingsUsersView,
        PERMISSIONS.settingsMenuPermissionsView,
      ]).map((item) => item.path),
    ).toEqual(['/settings/date-time', '/settings/users', '/settings/menu-permissions']);
    expect(
      availableSettingsMenuItems([PERMISSIONS.settingsIntegrationsView]).map((item) => item.path),
    ).toEqual(['/settings/date-time', '/settings/integrations']);
  });

  it('uses backend permissions rather than a built-in role allowlist', () => {
    expect(
      availableMenuItems('custom-sales-manager' as WorkspaceRole, [
        PERMISSIONS.overviewView,
        PERMISSIONS.workflowsView,
        PERMISSIONS.settingsRolesView,
      ]).map((item) => item.path),
    ).toEqual(['/workflows', '/settings']);
  });

  it('requires Leads view plus either Dashboard or Overview permission for Dashboard navigation', () => {
    expect(availableMenuItems('owner', [PERMISSIONS.overviewView])).toEqual([]);
    expect(
      availableMenuItems('owner', [PERMISSIONS.dashboardRead, PERMISSIONS.leadsView]).map(
        (item) => item.path,
      ),
    ).toEqual(['/overview', '/leads', '/follow-ups', '/bookings', '/leads/all', '/tasks']);
  });

  it('adds the All Leads menu once with the finalized key and permission', () => {
    const items = availableMenuItems('owner', [PERMISSIONS.leadsView]);
    const allLeads = items.filter((item) => item.key === 'all_leads');
    expect(allLeads).toHaveLength(1);
    expect(allLeads[0]).toEqual(
      expect.objectContaining({
        label: 'All Leads',
        path: '/leads/all',
        requiredPermissions: [PERMISSIONS.leadsView],
      }),
    );
    const withPatients = availableMenuItems('owner', [
      PERMISSIONS.leadsView,
      PERMISSIONS.customersView,
    ]);
    expect(withPatients.findIndex((item) => item.path === '/leads/all')).toBe(
      withPatients.findIndex((item) => item.path === '/patients') + 1,
    );
  });

  it('shows Reports only with both reports.view and leads.view', () => {
    expect(availableMenuItems('owner', [PERMISSIONS.reportsView])).toEqual([]);
    expect(
      availableMenuItems('owner', [PERMISSIONS.reportsView, PERMISSIONS.leadsView]).some(
        (item) => item.path === '/reports/lead-acquisition',
      ),
    ).toBe(true);
  });

  it('shows the Sender Accounts submenu only with mail view permission', () => {
    expect(availableMenuItems('owner', [PERMISSIONS.mailManage])).toEqual([]);
    const mail = availableMenuItems('owner', [PERMISSIONS.mailView])[0];
    expect(mail.label).toBe('Mail');
    expect(mail.children?.map((item) => item.path)).toEqual(['/mail/sender-accounts']);
  });

  it('shows Mail Templates independently using its backend permission', () => {
    const mail = availableMenuItems('owner', [PERMISSIONS.mailTemplatesView])[0];
    expect(mail.path).toBe('/mail');
    expect(mail.children?.map((item) => item.path)).toEqual(['/mail/templates']);
  });

  it('adds receiver navigation once with backend menu keys and permissions', () => {
    const mail = availableMenuItems('owner', [PERMISSIONS.mailReceiversView])[0];
    expect(mail.children).toEqual([
      expect.objectContaining({
        key: 'mail.receiver_accounts',
        path: '/mail/receiver-accounts',
        requiredPermissions: [PERMISSIONS.mailReceiversView],
      }),
    ]);

    const messages = availableMenuItems('owner', [PERMISSIONS.mailInboxView])[0];
    expect(messages.children).toEqual([
      expect.objectContaining({
        key: 'messages.receive_mail',
        path: '/messages/receive-mail',
        requiredPermissions: [PERMISSIONS.mailInboxView],
      }),
    ]);
  });

  it('shows all message inboxes only when the backend grants messages view', () => {
    expect(availableMenuItems('owner', [PERMISSIONS.messagesSend])).toEqual([]);
    const messages = availableMenuItems('owner', [PERMISSIONS.messagesView])[0];
    expect(messages.path).toBe('/messages');
    expect(messages.children?.map((item) => item.path)).toEqual([
      '/messages/whatsapp',
      '/messages/messenger',
      '/messages/instagram',
    ]);
  });

  it('shows Service under Configure only with services view permission', () => {
    expect(availableMenuItems('owner', [PERMISSIONS.servicesCreate])).toEqual([]);

    const configure = availableMenuItems('owner', [PERMISSIONS.servicesView])[0];
    expect(configure.label).toBe('Configure');
    expect(configure.path).toBe('/configure');
    expect(configure.children?.map((item) => [item.label, item.path])).toEqual([
      ['Service', '/configure/services'],
    ]);
  });
});
