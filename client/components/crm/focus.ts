// How a control shows its focus inside the CRM's own editors (an inline
// field, a record form): a lighter border and a faint halo, as the comment
// box does, instead of the primitives' heavier ring.
export const LIGHT_FOCUS =
  '[&_:focus-visible]:border-ring/50! [&_:focus-visible]:ring-2! [&_:focus-visible]:ring-ring/20!';

export const FORM_FOCUS =
  '[&_:is(input,textarea,[role=combobox]):focus-visible]:border-ring/50! [&_:is(input,textarea,[role=combobox]):focus-visible]:ring-2! [&_:is(input,textarea,[role=combobox]):focus-visible]:ring-ring/20!';

export const GROUP_FOCUS =
  'has-[[data-slot=input-group-control]:focus-visible]:border-ring/50 has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20';

export const CONTROL_FOCUS =
  'focus-visible:border-ring/50 focus-visible:ring-2 focus-visible:ring-ring/20';
