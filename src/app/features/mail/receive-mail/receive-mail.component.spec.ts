import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { API_CONFIG } from '../../../core/config/api.config';
import { ReceiveMailComponent } from './receive-mail.component';

describe('ReceiveMailComponent', () => {
  let fixture: ComponentFixture<ReceiveMailComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ReceiveMailComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(ReceiveMailComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the standalone component and its authorized-mailbox state', () => {
    fixture.detectChanges();
    http
      .expectOne(
        `${API_CONFIG.baseUrl}/mail/receiver-accounts?page=1&size=100&include_disconnected=true`,
      )
      .flush({
        success: true,
        data: { items: [], page: 1, size: 100, total: 0, pages: 0 },
      });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      'Receive Mail',
    );
  });
});
