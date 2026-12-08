import { Component, Input } from '@angular/core';
import { Params, RouterLink, UrlTree } from '@angular/router';

export type LeadsSection = 'list' | 'communication';

@Component({
  selector: 'app-leads-section-nav',
  imports: [RouterLink],
  templateUrl: './leads-section-nav.component.html',
  styleUrl: './leads-section-nav.component.css',
})
export class LeadsSectionNavComponent {
  @Input({ required: true }) active!: LeadsSection;
  @Input() leadListLink: string | UrlTree = '/leads';
  @Input() communicationQueryParams: Params | null = null;
}
