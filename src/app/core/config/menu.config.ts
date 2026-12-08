import { PermissionKey, PERMISSIONS, WorkspaceRole } from '../models/auth.models';

export interface MenuItem {
  key?: string;
  label: string;
  path: string;
  icon: string;
  exact?: boolean;
  requiredPermissions: PermissionKey[];
  requiredAnyPermissions?: PermissionKey[];
  permissionMatch?: 'all' | 'any';
  roleLabels?: Partial<Record<WorkspaceRole, string>>;
  children?: readonly MenuChildItem[];
}

export interface MenuChildItem {
  key?: string;
  label: string;
  path: string;
  requiredPermissions: PermissionKey[];
}

export interface SettingsMenuItem {
  label: string;
  description: string;
  path: string;
  requiredPermission?: PermissionKey;
}

export const SETTINGS_MENU: readonly SettingsMenuItem[] = [
  {
    label: 'Date & Time',
    description: 'Set the clinic timezone used for new scheduling.',
    path: '/settings/date-time',
  },
  {
    label: 'Role',
    description: 'Create and maintain workspace roles.',
    path: '/settings/roles',
    requiredPermission: PERMISSIONS.settingsRolesView,
  },
  {
    label: 'User Setup',
    description: 'Manage users and workspace access.',
    path: '/settings/users',
    requiredPermission: PERMISSIONS.settingsUsersView,
  },
  {
    label: 'Menu Permission',
    description: 'Configure role access by menu and action.',
    path: '/settings/menu-permissions',
    requiredPermission: PERMISSIONS.settingsMenuPermissionsView,
  },
  {
    label: 'Integrations',
    description: 'Check and connect workspace messaging integrations.',
    path: '/settings/integrations',
    requiredPermission: PERMISSIONS.settingsIntegrationsView,
  },
];

export const WORKSPACE_MENU: readonly MenuItem[] = [
  {
    label: 'Overview',
    path: '/overview',
    icon: 'overview',
    requiredPermissions: [PERMISSIONS.leadsView],
    requiredAnyPermissions: [PERMISSIONS.dashboardRead, PERMISSIONS.overviewView],
  },
  {
    label: 'Reports',
    path: '/reports/lead-acquisition',
    icon: 'reports',
    requiredPermissions: [PERMISSIONS.reportsView, PERMISSIONS.leadsView],
  },
  {
    label: 'Add Lead',
    path: '/leads',
    icon: 'leads',
    exact: true,
    requiredPermissions: [PERMISSIONS.leadsView],
  },
  {
    label: 'Follow-ups',
    path: '/follow-ups',
    icon: 'follow-ups',
    requiredPermissions: [PERMISSIONS.leadsView],
  },
  {
    label: 'Bookings',
    path: '/bookings',
    icon: 'bookings',
    requiredPermissions: [PERMISSIONS.leadsView],
  },
  {
    label: 'Patients',
    path: '/patients',
    icon: 'customers',
    requiredPermissions: [PERMISSIONS.customersView],
  },
  {
    key: 'all_leads',
    label: 'All Leads',
    path: '/leads/all',
    icon: 'leads',
    exact: true,
    requiredPermissions: [PERMISSIONS.leadsView],
  },
  {
    label: 'Tasks',
    path: '/tasks',
    icon: 'tasks',
    requiredPermissions: [PERMISSIONS.leadsView],
    children: [
      {
        label: 'My Tasks',
        path: '/tasks/my',
        requiredPermissions: [PERMISSIONS.leadsView],
      },
      {
        label: 'Today',
        path: '/tasks/today',
        requiredPermissions: [PERMISSIONS.leadsView],
      },
      {
        label: 'Overdue',
        path: '/tasks/overdue',
        requiredPermissions: [PERMISSIONS.leadsView],
      },
    ],
  },
  {
    label: 'Workflows',
    path: '/workflows',
    icon: 'workflows',
    requiredPermissions: [PERMISSIONS.workflowsView],
  },
  {
    label: 'Audits',
    path: '/audits',
    icon: 'audits',
    requiredPermissions: [PERMISSIONS.auditsView],
  },
  {
    label: 'Templates',
    path: '/templates',
    icon: 'templates',
    requiredPermissions: [PERMISSIONS.templatesView],
  },
  {
    label: 'Messages',
    path: '/messages',
    icon: 'messages',
    requiredPermissions: [PERMISSIONS.messagesView, PERMISSIONS.mailInboxView],
    permissionMatch: 'any',
    children: [
      {
        label: 'WhatsApp',
        path: '/messages/whatsapp',
        requiredPermissions: [PERMISSIONS.messagesView],
      },
      {
        label: 'Messenger',
        path: '/messages/messenger',
        requiredPermissions: [PERMISSIONS.messagesView],
      },
      {
        label: 'Instagram',
        path: '/messages/instagram',
        requiredPermissions: [PERMISSIONS.messagesView],
      },
      {
        key: 'messages.receive_mail',
        label: 'Receive Mail',
        path: '/messages/receive-mail',
        requiredPermissions: [PERMISSIONS.mailInboxView],
      },
    ],
  },
  {
    label: 'Mail',
    path: '/mail',
    icon: 'mail',
    requiredPermissions: [
      PERMISSIONS.mailView,
      PERMISSIONS.mailTemplatesView,
      PERMISSIONS.mailReceiversView,
    ],
    permissionMatch: 'any',
    children: [
      {
        label: 'Sender Accounts',
        path: '/mail/sender-accounts',
        requiredPermissions: [PERMISSIONS.mailView],
      },
      {
        key: 'mail.receiver_accounts',
        label: 'Receiver Accounts',
        path: '/mail/receiver-accounts',
        requiredPermissions: [PERMISSIONS.mailReceiversView],
      },
      {
        label: 'Mail Templates',
        path: '/mail/templates',
        requiredPermissions: [PERMISSIONS.mailTemplatesView],
      },
    ],
  },
  {
    label: 'Configure',
    path: '/configure',
    icon: 'configure',
    requiredPermissions: [PERMISSIONS.servicesView],
    children: [
      {
        label: 'Service',
        path: '/configure/services',
        requiredPermissions: [PERMISSIONS.servicesView],
      },
    ],
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: 'settings',
    requiredPermissions: [
      PERMISSIONS.tenantSettingsManage,
      PERMISSIONS.settingsRolesView,
      PERMISSIONS.settingsUsersView,
      PERMISSIONS.settingsMenuPermissionsView,
      PERMISSIONS.settingsIntegrationsView,
    ],
    permissionMatch: 'any',
  },
];

export function availableMenuItems(
  role: WorkspaceRole | null,
  permissions: readonly PermissionKey[],
): MenuItem[] {
  return WORKSPACE_MENU.filter((item) => {
    const requiredAllowed =
      item.permissionMatch === 'any'
        ? item.requiredPermissions.some((permission) => permissions.includes(permission))
        : item.requiredPermissions.every((permission) => permissions.includes(permission));
    const anyAllowed =
      !item.requiredAnyPermissions?.length ||
      item.requiredAnyPermissions.some((permission) => permissions.includes(permission));
    return requiredAllowed && anyAllowed;
  }).map((item) => ({
    ...item,
    children: item.children?.filter((child) =>
      child.requiredPermissions.every((permission) => permissions.includes(permission)),
    ),
  }));
}

export function availableSettingsMenuItems(
  permissions: readonly PermissionKey[],
): SettingsMenuItem[] {
  return SETTINGS_MENU.filter(
    (item) => !item.requiredPermission || permissions.includes(item.requiredPermission),
  );
}
