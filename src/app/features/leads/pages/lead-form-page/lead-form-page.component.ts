import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ClinicLeadFormComponent } from '../../components/clinic-lead-form/clinic-lead-form.component';
import { ClinicLead } from '../../models/clinic-intake.models';
import { LeadFormComponent } from '../../components/lead-form/lead-form.component';
import { Lead } from '../../models/lead.models';
import { leadErrorDetails } from '../../services/lead-errors';
import { LeadsService } from '../../services/leads.service';
import { ClinicIntakeService } from '../../services/clinic-intake.service';

@Component({
  selector: 'app-lead-form-page',
  imports: [RouterLink, LeadFormComponent, ClinicLeadFormComponent],
  templateUrl: './lead-form-page.component.html',
})
export class LeadFormPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly leads = inject(LeadsService);
  private readonly clinic = inject(ClinicIntakeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly leadId = this.route.snapshot.paramMap.get('id');
  protected readonly editing = Boolean(this.leadId);
  protected readonly lead = signal<Lead | null>(null);
  protected readonly clinicLead = signal<ClinicLead | null>(null);
  protected readonly clinicMode = signal(!this.editing);
  protected readonly clinicDetectionWarning = signal('');
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal('');

  constructor() {
    if (this.leadId) this.loadLead();
  }

  protected loadLead(): void {
    if (!this.leadId) return;
    this.loading.set(true);
    this.errorMessage.set('');
    this.leads
      .get(this.leadId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          this.lead.set(data);
          this.detectClinicIntake();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.errorMessage.set(leadErrorDetails(error, 'Unable to load this lead.').message);
        },
      });
  }

  protected finish(saved: Lead): void {
    if (this.editing) {
      void this.router.navigate(['/leads', saved.id], { queryParams: { saved: '1' } });
      return;
    }
    void this.router.navigateByUrl(this.leadListPageOneUrl());
  }

  protected finishClinic(saved: ClinicLead): void {
    if (this.editing) {
      void this.router.navigate(['/leads', saved.id], { queryParams: { saved: '1' } });
      return;
    }
    void this.router.navigateByUrl(this.leadListPageOneUrl());
  }

  protected cancel(): void {
    void this.router.navigate(this.leadId ? ['/leads', this.leadId] : ['/leads']);
  }

  protected cancelClinic(): void {
    this.cancel();
  }

  private detectClinicIntake(): void {
    if (!this.leadId) return;
    this.clinicDetectionWarning.set('');
    this.clinic
      .get(this.leadId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => {
          this.clinicLead.set(data);
          this.clinicMode.set(true);
        },
        error: (error: unknown) => {
          this.clinicLead.set(null);
          this.clinicMode.set(false);
          if (error instanceof HttpErrorResponse && error.status === 404) {
            this.clinicDetectionWarning.set(
              'This historical lead has no clinic intake. The clinic PATCH endpoint cannot initialize it, so the existing lead editor is shown and no clinic data has been invented.',
            );
            return;
          }
          this.clinicDetectionWarning.set(
            leadErrorDetails(
              error,
              'Clinic intake could not be checked. The normal lead editor remains available.',
            ).message,
          );
        },
      });
  }

  private leadListPageOneUrl() {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    if (!returnUrl) {
      return this.router.createUrlTree(['/leads'], { queryParams: { page: 1 } });
    }

    const parsed = this.router.parseUrl(returnUrl);
    const primarySegments = parsed.root.children['primary']?.segments.map(
      (segment) => segment.path,
    );
    const isLeadList = primarySegments?.length === 1 && primarySegments[0] === 'leads';
    return this.router.createUrlTree(['/leads'], {
      queryParams: { ...(isLeadList ? parsed.queryParams : {}), page: 1 },
    });
  }
}
