import { Location } from '@angular/common';
import { SpyLocation, provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { LeadsSectionNavComponent } from './leads-section-nav.component';

@Component({ template: '' })
class EmptyRouteComponent {}

describe('LeadsSectionNavComponent', () => {
  let fixture: ComponentFixture<LeadsSectionNavComponent>;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LeadsSectionNavComponent],
      providers: [
        provideLocationMocks(),
        provideRouter([
          { path: 'leads', component: EmptyRouteComponent },
          { path: 'leads/communications', component: EmptyRouteComponent },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(LeadsSectionNavComponent);
  });

  it('renders both links and marks Lead list active while preserving its URL for Communication', () => {
    fixture.componentRef.setInput('active', 'list');
    fixture.componentRef.setInput('communicationQueryParams', {
      returnUrl: '/leads?search=Jane&page=2',
    });
    fixture.detectChanges();

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links).toHaveLength(2);
    expect(links[0].textContent?.trim()).toBe('Lead list');
    expect(links[0].getAttribute('href')).toBe('/leads');
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[1].textContent?.trim()).toBe('Communication');
    expect(links[1].getAttribute('href')).toContain('/leads/communications?returnUrl=');
    expect(decodeURIComponent(links[1].getAttribute('href') || '')).toContain(
      'returnUrl=/leads?search=Jane&page=2',
    );
  });

  it('marks Communication active and restores the supplied filtered Lead-list URL', () => {
    fixture.componentRef.setInput('active', 'communication');
    fixture.componentRef.setInput(
      'leadListLink',
      router.parseUrl('/leads?search=Jane&status=qualified&page=3'),
    );
    fixture.detectChanges();

    const links = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(links[0].getAttribute('href')).toBe('/leads?search=Jane&status=qualified&page=3');
    expect(links[0].getAttribute('aria-current')).toBeNull();
    expect(links[1].getAttribute('href')).toBe('/leads/communications');
    expect(links[1].getAttribute('aria-current')).toBe('page');
  });

  it('supports direct Communication navigation and browser back to filtered Leads', async () => {
    const location = TestBed.inject(Location) as SpyLocation;
    router.initialNavigation();
    await router.navigateByUrl('/leads?search=Jane&page=2');
    await router.navigateByUrl(
      '/leads/communications?returnUrl=%2Fleads%3Fsearch%3DJane%26page%3D2',
    );
    expect(router.url).toBe('/leads/communications?returnUrl=%2Fleads%3Fsearch%3DJane%26page%3D2');

    location.simulateUrlPop('/leads?search=Jane&page=2');
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/leads?search=Jane&page=2');
  });
});
