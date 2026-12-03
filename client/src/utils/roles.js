export const ROLES = {
  ADMIN: 'admin',
  RECEPTIONIST: 'receptionist',
  DOCTOR: 'doctor',
  NURSE: 'nurse',
  PHARMACIST: 'pharmacist',
  LAB: 'lab',
};

export const ROLE_LABELS = {
  admin: 'Administrator',
  receptionist: 'Receptionist',
  doctor: 'Doctor',
  nurse: 'Nurse',
  pharmacist: 'Pharmacist',
  lab: 'Lab Technician',
};

export const CLINICAL_OPERATIONS_ROLES = [
  ROLES.ADMIN,
  ROLES.RECEPTIONIST,
  ROLES.DOCTOR,
  ROLES.NURSE,
];

export const ROUTE_ACCESS = {
  dashboard: [
    ROLES.ADMIN,
    ROLES.RECEPTIONIST,
    ROLES.DOCTOR,
    ROLES.NURSE,
    ROLES.PHARMACIST,
    ROLES.LAB,
  ],
  patients: [ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.DOCTOR, ROLES.NURSE],
  appointments: [ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.DOCTOR, ROLES.NURSE],
  beds: [ROLES.ADMIN, ROLES.DOCTOR, ROLES.NURSE],
  followups: [ROLES.ADMIN, ROLES.DOCTOR, ROLES.NURSE],
};

// Note: Sidebar visibility follows exact role spec from requirements:
// admin: all
// receptionist: Dashboard, Patients, Appointments
// doctor: Dashboard, Patients, Appointments, Bed board, Follow-ups
// nurse: Dashboard, Patients, Appointments, Bed board, Follow-ups
// pharmacist, lab: Dashboard only (placeholder for later phases)
export const NAV_ITEMS = [
  {
    key: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    roles: ROUTE_ACCESS.dashboard,
  },
  {
    key: 'patients',
    path: '/patients',
    label: 'Patients',
    roles: ROUTE_ACCESS.patients,
  },
  {
    key: 'appointments',
    path: '/appointments',
    label: 'Appointments',
    roles: ROUTE_ACCESS.appointments,
  },
  {
    key: 'beds',
    path: '/beds',
    label: 'Bed Board',
    roles: ROUTE_ACCESS.beds,
  },
  {
    key: 'followups',
    path: '/followups',
    label: 'Follow-ups',
    roles: ROUTE_ACCESS.followups,
  },
];

export const hasAnyRole = (user, allowedRoles) => {
  if (!user || !user.role) return false;
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  return allowedRoles.includes(user.role);
};

export const canCreateOrEditPatient = (role) =>
  role === ROLES.ADMIN || role === ROLES.RECEPTIONIST;

export const canDeletePatient = (role) => role === ROLES.ADMIN;

export const canViewClinicalNotes = (role) =>
  [ROLES.ADMIN, ROLES.DOCTOR, ROLES.NURSE].includes(role);

export const canBookAppointment = (role) =>
  role === ROLES.ADMIN || role === ROLES.RECEPTIONIST;

export const canMoveFlowStage = (role) =>
  [ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.DOCTOR, ROLES.NURSE].includes(role);

export const canUpdateBedStatus = (role) =>
  role === ROLES.ADMIN || role === ROLES.NURSE;

export const canAdmitPatient = (role) =>
  [ROLES.ADMIN, ROLES.DOCTOR, ROLES.NURSE].includes(role);

export const canDischargePatient = (role) =>
  role === ROLES.ADMIN || role === ROLES.DOCTOR;

export const canRecordFollowUp = (role) =>
  [ROLES.ADMIN, ROLES.DOCTOR, ROLES.NURSE, ROLES.RECEPTIONIST].includes(role);

export const ALLOWED_STATUS_TRANSITIONS = {
  booked: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_consultation', 'cancelled'],
  in_consultation: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export const getAllowedAppointmentActions = (currentStatus, role) => {
  const validNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
  const roleAllowedTargets = {
    admin: ['checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'],
    receptionist: ['checked_in', 'cancelled', 'no_show'],
    doctor: ['in_consultation', 'completed'],
    nurse: ['in_consultation', 'completed'],
  };

  const permitted = roleAllowedTargets[role] || [];
  return validNext.filter((status) => permitted.includes(status));
};

export const FLOW_STAGE_ORDER = [
  'waiting',
  'consultation',
  'lab',
  'pharmacy',
  'billing',
  'done',
];

export const FLOW_STAGE_LABELS = {
  waiting: 'Waiting',
  consultation: 'Consultation',
  lab: 'Lab',
  pharmacy: 'Pharmacy',
  billing: 'Billing',
  done: 'Done',
};
