import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnChanges,
  SimpleChanges,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  ClinicContactMethod,
  ClinicLead,
  ClinicLookupSelection,
  ClinicServiceSelection,
} from '../../models/clinic-intake.models';
import { ClinicIntakeService } from '../../services/clinic-intake.service';
import { leadErrorDetails } from '../../services/lead-errors';

@Component({
  selector: 'app-clinic-lead-detail',
  imports: [DatePipe],
  templateUrl: './clinic-lead-detail.component.html',
  styleUrl: './clinic-lead-detail.component.css',
})
export class ClinicLeadDetailComponent implements OnChanges {
  readonly leadId = input.required<string>();
  readonly assignedOwnerLabel = input<string | null>(null);

  private readonly clinic = inject(ClinicIntakeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(false);
  protected readonly record = signal<ClinicLead | null>(null);
  protected readonly errorMessage = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['leadId']) this.load();
  }

  protected load(): void {
    const leadId = this.leadId();
    if (!leadId) return;
    this.loading.set(true);
    this.errorMessage.set('');
    this.clinic
      .get(leadId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ data }) => this.record.set(data),
        error: (error: unknown) => {
          this.record.set(null);
          if (error instanceof HttpErrorResponse && error.status === 404) return;
          this.errorMessage.set(
            leadErrorDetails(error, 'Unable to load clinic intake details.').message,
          );
        },
      });
  }

  protected value(label: string | null | undefined): string {
    return label || 'Not provided';
  }

  protected yesNo(value: boolean): string {
    return value ? 'Yes' : 'No';
  }

  protected contactMethodLabel(value: ClinicContactMethod): string {
    return {
      phone_call: 'Phone call',
      text_message: 'Text message',
      email: 'Email',
      whatsapp: 'WhatsApp',
    }[value];
  }

  protected selectionLabel(
    selection: ClinicLookupSelection | ClinicServiceSelection | null | undefined,
  ): string {
    if (!selection) return 'Not provided';
    return `${selection.label}${selection.is_active ? '' : ' (inactive)'}`;
  }
}
