import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'overview',
    renderMode: RenderMode.Client,
  },
  {
    path: 'reports/**',
    renderMode: RenderMode.Client,
  },
  {
    path: 'messages/**',
    renderMode: RenderMode.Client,
  },
  {
    path: 'mail/receiver-accounts',
    renderMode: RenderMode.Client,
  },
  {
    path: 'mail/templates/:id/edit',
    renderMode: RenderMode.Client,
  },
  {
    path: 'leads/communications',
    renderMode: RenderMode.Client,
  },
  {
    path: 'leads/all',
    renderMode: RenderMode.Client,
  },
  {
    path: 'leads/:id/edit',
    renderMode: RenderMode.Client,
  },
  {
    path: 'leads/:id',
    renderMode: RenderMode.Client,
  },
  {
    path: 'patients/**',
    renderMode: RenderMode.Client,
  },
  {
    path: 'customers/:id/edit',
    renderMode: RenderMode.Client,
  },
  {
    path: 'customers/:id',
    renderMode: RenderMode.Client,
  },
  {
    path: 'customers',
    renderMode: RenderMode.Client,
  },
  {
    path: 'tasks/**',
    renderMode: RenderMode.Client,
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender,
  },
];
