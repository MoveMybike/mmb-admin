// Role rules shared by the routes, the side menu and the navbar, so they always agree.
// Roles come from the stored login user (set by AuthService.login).

export const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch (e) {
    return null;
  }
};

export const readStoredRoles = (user = readStoredUser()) => user?.roles || [];

const has = (roles, ...names) => names.some((n) => roles.includes(n));

export const isAdmin = (roles = readStoredRoles()) => has(roles, 'ROLE_ADMIN');

// City Manager with no other booking role: Bookings only, limited statuses.
export const isCityManagerOnly = (roles = readStoredRoles()) =>
  has(roles, 'ROLE_CITY_MANAGER') && !has(roles, 'ROLE_ADMIN', 'ROLE_OPERATOR', 'ROLE_BOOKING_AGENT');

// Operator and not Admin: Bookings and Booking Enquiry.
export const isOperatorOnly = (roles = readStoredRoles()) =>
  has(roles, 'ROLE_OPERATOR') && !has(roles, 'ROLE_ADMIN');

// Page access (screen side; the backend still enforces its own rules).
export const canSeeEnquiries = (roles = readStoredRoles()) => !isCityManagerOnly(roles);
// From City, To City, Price: not for City Managers, Operators or Booking Agents (Admin only in practice).
export const canSeeMasterData = (roles = readStoredRoles()) =>
  !isCityManagerOnly(roles) && !isOperatorOnly(roles) && !isAgentOnly(roles);
export const canManageUsers = (roles = readStoredRoles()) => isAdmin(roles);

// Booking agents (vendors): Admin manages them and pays commission. Admin / Operator pick a vendor on
// a booking and see every vendor's commission; an agent login sees its own vendor's commission.
export const canManageAgents = (roles = readStoredRoles()) => isAdmin(roles);
export const isAdminOrOperator = (roles = readStoredRoles()) => has(roles, 'ROLE_ADMIN', 'ROLE_OPERATOR');
export const isAgentOnly = (roles = readStoredRoles()) =>
  has(roles, 'ROLE_BOOKING_AGENT') && !has(roles, 'ROLE_ADMIN', 'ROLE_OPERATOR');
// Same rule as the backend (CurrentUser.isVendorScoped): an agent login without Admin / Operator /
// City Manager sees only its own vendor's bookings and enquiries.
export const isVendorScopedAgent = (roles = readStoredRoles()) =>
  isAgentOnly(roles) && !has(roles, 'ROLE_CITY_MANAGER');
export const canSeeCommission =(roles = readStoredRoles()) => isAdminOrOperator(roles) || isAgentOnly(roles);

const ROLE_LABELS = {
  ROLE_ADMIN: 'Admin',
  ROLE_OPERATOR: 'Operator',
  ROLE_CITY_MANAGER: 'City Manager',
  ROLE_BOOKING_AGENT: 'Booking Agent',
  ROLE_MODERATOR: 'Moderator',
  ROLE_USER: 'User',
};

// "ROLE_CITY_MANAGER" -> "City Manager"; unknown roles are tidied the same way.
export const roleLabel = (role) =>
  ROLE_LABELS[role]
  || String(role || '').replace(/^ROLE_/, '').toLowerCase().replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

// The most senior role, for the navbar ("Admin" over "Operator", …).
const ROLE_ORDER = ['ROLE_ADMIN', 'ROLE_OPERATOR', 'ROLE_BOOKING_AGENT', 'ROLE_CITY_MANAGER', 'ROLE_MODERATOR', 'ROLE_USER'];
export const primaryRoleLabel = (roles = readStoredRoles()) => {
  const top = ROLE_ORDER.find((r) => roles.includes(r)) || roles[0];
  return top ? roleLabel(top) : '';
};
