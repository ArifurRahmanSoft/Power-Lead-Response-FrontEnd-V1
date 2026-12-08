import { routes } from '../../app.routes';
import { serverRoutes } from '../../app.routes.server';
import { PERMISSIONS } from '../../core/models/auth.models';
import { RenderMode } from '@angular/ssr';

describe('mail routes', () => {
  const workspace = routes.find((route) => route.path === '');
  const children = workspace?.children || [];

  it('guards Sender Accounts with the backend mail view permission', () => {
    const route = children.find((item) => item.path === 'mail/sender-accounts');
    expect(route?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailView]);
    expect(route?.canActivate?.length).toBe(1);
  });

  it('redirects the Mail parent route to Sender Accounts', () => {
    const route = children.find((item) => item.path === 'mail');
    expect(route?.redirectTo).toBe('mail/sender-accounts');
  });

  it('guards Receiver Accounts with the receiver view permission', () => {
    const route = children.find((item) => item.path === 'mail/receiver-accounts');
    expect(route?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailReceiversView]);
    expect(route?.canActivate?.length).toBe(1);
  });

  it('guards Receive Mail and its unsent draft with inbox view permission', () => {
    const route = children.find((item) => item.path === 'messages/receive-mail');
    expect(route?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailInboxView]);
    expect(route?.canActivate?.length).toBe(1);
    expect(route?.canDeactivate?.length).toBe(1);
  });

  it('keeps OAuth-dependent mail screens out of static prerendering', () => {
    expect(
      serverRoutes.find((route) => route.path === 'mail/receiver-accounts')?.renderMode,
    ).toBe(RenderMode.Client);
    expect(serverRoutes.find((route) => route.path === 'messages/**')?.renderMode).toBe(
      RenderMode.Client,
    );
  });

  it('guards template screens with backend template permissions', () => {
    const list = children.find((item) => item.path === 'mail/templates');
    const create = children.find((item) => item.path === 'mail/templates/new');
    const edit = children.find((item) => item.path === 'mail/templates/:id/edit');
    expect(list?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailTemplatesView]);
    expect(create?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailTemplatesManage]);
    expect(edit?.data?.['requiredPermissions']).toEqual([PERMISSIONS.mailTemplatesManage]);
    expect(list?.canDeactivate?.length).toBe(1);
    expect(create?.canDeactivate?.length).toBe(1);
  });
});
