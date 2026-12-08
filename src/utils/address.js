// Door pickup / delivery addresses are one free-text field: addressDoorpick (from) and
// addressDoordel (to). Older bookings may only have the legacy parts (street, landmark,
// locality, city, state, zip), so these helpers fall back to joining them.

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

const joinParts = (parts) => parts.map(clean).filter(Boolean).join(', ');

/** The full pickup (from) address text, or '' when none is on file. */
export const fromAddressText = (a) =>
  clean(a?.addressDoorpick)
  || joinParts([a?.streetDoorpick, a?.lmDoorpick, a?.localityDoorpick, a?.cityDoorpick, a?.stateDoorpick, a?.zipDoorpick]);

/** The full delivery (to) address text, or '' when none is on file. */
export const toAddressText = (a) =>
  clean(a?.addressDoordel)
  || joinParts([a?.streetDoordel, a?.lmDoordel, a?.localityDoordel, a?.cityDoordel, a?.stateDoordel, a?.zipDoordel]);

/** Matches the backend column length. */
export const ADDRESS_MAX = 1000;
