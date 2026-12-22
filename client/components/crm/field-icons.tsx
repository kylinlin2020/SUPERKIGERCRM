import {
  Activity,
  AlignLeft,
  ArrowRightLeft,
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CircleDollarSign,
  CircleDot,
  CircleSlash,
  Clock,
  Factory,
  Flag,
  Globe,
  Handshake,
  Hash,
  IdCard,
  Link2,
  ListChecks,
  Mail,
  MapPin,
  MapPinned,
  Pause,
  Phone,
  Radar,
  Signpost,
  Star,
  Tag,
  Type,
  UserRound,
  UserRoundCheck,
  UsersRound,
  VenusAndMars,
  type LucideIcon,
} from 'lucide-react';
import { createElement, type ReactElement } from 'react';

// Each particular's icon before its label on a record page, by the field it
// shows (the menu's icons for a linked lead, deal and company), so a long
// column of rows is read at a glance; the groups' headings carry none.
const FIELD_ICONS: Record<string, LucideIcon> = {
  // A deal's company's latest signal (company-signals.tsx).
  signals: Activity,
  ownerId: UserRound,
  approverId: UserRoundCheck,
  internalParticipants: UsersRound,
  status: CircleDot,
  stage: Flag,
  source: Signpost,
  name: IdCard,
  jobTitle: BriefcaseBusiness,
  phone: Phone,
  email: Mail,
  company: Building2,
  companyId: Building2,
  website: Globe,
  // A plain link: LinkedIn's own mark is a brand icon lucide is removing.
  linkedin: Link2,
  industry: Factory,
  employees: UsersRound,
  region: MapPin,
  location: MapPin,
  address: MapPinned,
  companyDescription: AlignLeft,
  description: AlignLeft,
  message: AlignLeft,
  amount: CircleDollarSign,
  annualRevenue: CircleDollarSign,
  gender: VenusAndMars,
  // A contact's: the star the contacts tab marks the primary one with.
  primary: Star,
  employed: BadgeCheck,
  expectedCloseAt: CalendarDays,
  resumeAt: CalendarClock,
  createdAt: CalendarPlus,
  updatedAt: CalendarClock,
  dueAt: Clock,
  businessType: Tag,
  topic: Tag,
  type: Tag,
  pauseReason: Pause,
  lostReason: CircleSlash,
  invalidReason: CircleSlash,
  churnReason: CircleSlash,
  leadId: Radar,
  opportunityId: Handshake,
  convertedFrom: ArrowRightLeft,
};

// An administrator's own field (custom-fields.tsx) by its type, as it has
// no name the CRM knows.
const TYPE_ICONS: Record<string, LucideIcon> = {
  text: Type,
  textarea: AlignLeft,
  number: Hash,
  date: CalendarDays,
  select: CircleDot,
  multi: ListChecks,
  url: Link2,
};

// A field without one of its own reads under a plain tag.
export function FieldIcon({
  field,
  type,
}: {
  field: string;
  // A custom field's type, which picks its icon instead.
  type?: string;
}): ReactElement {
  const icon = (type && TYPE_ICONS[type]) || FIELD_ICONS[field] || Tag;
  return createElement(icon, {
    'aria-hidden': true,
    className: 'size-3.5 shrink-0',
  });
}
