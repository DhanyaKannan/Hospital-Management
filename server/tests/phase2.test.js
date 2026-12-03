const request = require('supertest');
const mockBcrypt = require('bcryptjs');
const mockMongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_for_hms_phase2';
process.env.JWT_EXPIRES_IN = '1d';

const mockStore = {
  users: [],
  patients: [],
  appointments: [],
  beds: [],
  admissions: [],
  followUps: [],
  auditLogs: [],
  tokenCounters: {},
};

const getNestedValue = (obj, path) => {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
};

const matchesFilter = (doc, filter = {}) => {
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(val)) {
      if (!val.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and' && Array.isArray(val)) {
      if (!val.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }

    const docVal = getNestedValue(doc, key);

    if (val && typeof val === 'object' && !(val instanceof Date) && !(val instanceof RegExp)) {
      if ('$exists' in val) {
        const exists = docVal !== undefined && docVal !== null;
        if (val.$exists !== exists) return false;
      }
      if ('$ne' in val) {
        if (val.$ne === null) {
          if (docVal === null || docVal === undefined) return false;
        } else if (String(docVal) === String(val.$ne)) {
          return false;
        }
      }
      if ('$in' in val) {
        if (!val.$in.some((item) => String(item) === String(docVal))) return false;
      }
      if ('$nin' in val) {
        if (val.$nin.some((item) => String(item) === String(docVal))) return false;
      }
      if ('$gte' in val) {
        if (new Date(docVal).getTime() < new Date(val.$gte).getTime()) return false;
      }
      if ('$lte' in val) {
        if (new Date(docVal).getTime() > new Date(val.$lte).getTime()) return false;
      }
    } else if (val instanceof RegExp) {
      if (!val.test(String(docVal || ''))) return false;
    } else if (val === null) {
      if (docVal !== null && docVal !== undefined) return false;
    } else if (val instanceof Date) {
      if (!docVal || new Date(docVal).getTime() !== val.getTime()) return false;
    } else if (String(docVal) !== String(val)) {
      return false;
    }
  }
  return true;
};

const pickFields = (obj, selectStr) => {
  if (!obj || !selectStr) return obj ? { ...obj } : obj;
  const fields = selectStr.split(/\s+/).filter(Boolean);
  const out = { _id: obj._id };
  for (const f of fields) {
    if (f in obj) out[f] = obj[f];
  }
  return out;
};

const resolvePopulate = (doc, spec) => {
  if (!doc || !spec) return;
  const list = Array.isArray(spec) ? spec : [spec];
  for (const item of list) {
    const path = typeof item === 'string' ? item : item.path;
    const select = typeof item === 'object' ? item.select : null;
    const nested = typeof item === 'object' ? item.populate : null;

    if (path === 'patient' && doc.patient) {
      const found = mockStore.patients.find((p) => String(p._id) === String(doc.patient._id || doc.patient));
      doc.patient = found ? pickFields(found, select) : null;
    } else if (path === 'doctor' && doc.doctor) {
      const found = mockStore.users.find((u) => String(u._id) === String(doc.doctor._id || doc.doctor));
      doc.doctor = found ? pickFields(found, select) : null;
    } else if (path === 'bed' && doc.bed) {
      const found = mockStore.beds.find((b) => String(b._id) === String(doc.bed._id || doc.bed));
      doc.bed = found ? pickFields(found, select) : null;
    } else if (path === 'admission' && doc.admission) {
      const found = mockStore.admissions.find((a) => String(a._id) === String(doc.admission._id || doc.admission));
      doc.admission = found ? pickFields(found, select) : null;
    } else if (path === 'currentAdmission' && doc.currentAdmission) {
      const found = mockStore.admissions.find(
        (a) => String(a._id) === String(doc.currentAdmission._id || doc.currentAdmission)
      );
      if (found) {
        const copy = pickFields(found, select);
        if (nested) resolvePopulate(copy, nested);
        doc.currentAdmission = copy;
      } else {
        doc.currentAdmission = null;
      }
    } else if (path === 'attempts.calledBy' && Array.isArray(doc.attempts)) {
      doc.attempts = doc.attempts.map((a) => {
        const found = mockStore.users.find((u) => String(u._id) === String(a.calledBy._id || a.calledBy));
        return { ...a, calledBy: found ? pickFields(found, select) : a.calledBy };
      });
    }
  }
};

const wrapDoc = (collectionKey, raw) => {
  if (!raw) return null;
  const doc = {
    ...raw,
    async populate(spec) {
      resolvePopulate(this, spec);
      return this;
    },
    toObject() {
      const out = { ...this };
      delete out.toObject;
      delete out.save;
      delete out.populate;
      return out;
    },
    async save() {
      const arr = mockStore[collectionKey];
      const idx = arr.findIndex((item) => String(item._id) === String(this._id));
      const clean = this.toObject();
      for (const refField of ['patient', 'doctor', 'bed', 'admission', 'currentAdmission']) {
        if (clean[refField] && typeof clean[refField] === 'object' && clean[refField]._id) {
          clean[refField] = clean[refField]._id;
        }
      }
      if (Array.isArray(clean.attempts)) {
        clean.attempts = clean.attempts.map((a) => ({
          ...a,
          calledBy: a.calledBy && a.calledBy._id ? a.calledBy._id : a.calledBy,
        }));
      }
      clean.updatedAt = new Date();
      if (idx !== -1) {
        arr[idx] = clean;
      }
      return this;
    },
  };
  return doc;
};

const makeQuery = (resolver) => {
  const state = { sortArg: null, skipVal: 0, limitVal: null, selectArg: null, populates: [] };
  const query = {
    select(arg) {
      state.selectArg = arg;
      return query;
    },
    sort(arg) {
      state.sortArg = arg;
      return query;
    },
    skip(val) {
      state.skipVal = val;
      return query;
    },
    limit(val) {
      state.limitVal = val;
      return query;
    },
    populate(arg) {
      state.populates.push(arg);
      return query;
    },
    lean() {
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => resolver(state))
        .then(resolve, reject);
    },
  };
  return query;
};

const sortItems = (items, sortArg) => {
  if (!sortArg) return items;
  const entries = Object.entries(sortArg);
  return [...items].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = a[field] instanceof Date ? a[field].getTime() : a[field];
      const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
    }
    return 0;
  });
};

const wrapUserDoc = (raw, selectArg) => {
  if (!raw) return null;
  const copy = { ...raw };
  if (selectArg !== '+passwordHash') delete copy.passwordHash;
  copy.comparePassword = async (candidate) => mockBcrypt.compare(candidate, raw.passwordHash);
  copy.toObject = () => {
    const out = { ...copy };
    delete out.comparePassword;
    delete out.toObject;
    delete out.passwordHash;
    return out;
  };
  return copy;
};

jest.mock('../models/User', () => {
  const ROLES = ['admin', 'receptionist', 'doctor', 'nurse', 'pharmacist', 'lab'];
  return {
    ROLES,
    findOne: jest.fn((filter) =>
      makeQuery(({ selectArg }) => {
        const found = mockStore.users.find((u) => matchesFilter(u, filter));
        return wrapUserDoc(found, selectArg);
      })
    ),
    findById: jest.fn((id) =>
      makeQuery(({ selectArg }) => {
        const found = mockStore.users.find((u) => String(u._id) === String(id));
        return wrapUserDoc(found, selectArg);
      })
    ),
  };
});

jest.mock('../models/Patient', () => ({
  GENDERS: ['male', 'female', 'other'],
  BLOOD_GROUPS: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'],
  findOne: jest.fn((filter) =>
    makeQuery(() => {
      const found = mockStore.patients.find((p) => matchesFilter(p, filter));
      return wrapDoc('patients', found);
    })
  ),
}));

jest.mock('../models/Appointment', () => {
  const actual = jest.requireActual('../models/Appointment');
  return {
    APPOINTMENT_STATUSES: actual.APPOINTMENT_STATUSES,
    FLOW_STAGES: actual.FLOW_STAGES,
    ALLOWED_STATUS_TRANSITIONS: actual.ALLOWED_STATUS_TRANSITIONS,
    create: jest.fn(async (data) => {
      const now = new Date();
      const doc = {
        _id: new mockMongoose.Types.ObjectId(),
        reason: '',
        department: '',
        notes: '',
        status: 'booked',
        flowStage: 'waiting',
        stageHistory: [],
        checkedInAt: null,
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      mockStore.appointments.push(doc);
      return wrapDoc('appointments', doc);
    }),
    findOne: jest.fn((filter) =>
      makeQuery(({ sortArg }) => {
        let items = mockStore.appointments.filter((a) => matchesFilter(a, filter));
        items = sortItems(items, sortArg);
        return wrapDoc('appointments', items[0] || null);
      })
    ),
    findById: jest.fn((id) =>
      makeQuery(() => {
        const found = mockStore.appointments.find((a) => String(a._id) === String(id));
        return wrapDoc('appointments', found);
      })
    ),
    find: jest.fn((filter = {}) =>
      makeQuery(({ sortArg, skipVal, limitVal, populates }) => {
        let items = mockStore.appointments.filter((a) => matchesFilter(a, filter));
        items = sortItems(items, sortArg);
        if (skipVal) items = items.slice(skipVal);
        if (limitVal !== null) items = items.slice(0, limitVal);
        return items.map((item) => {
          const wrapped = wrapDoc('appointments', item);
          populates.forEach((p) => resolvePopulate(wrapped, p));
          return wrapped;
        });
      })
    ),
    countDocuments: jest.fn(async (filter = {}) => {
      return mockStore.appointments.filter((a) => matchesFilter(a, filter)).length;
    }),
    aggregate: jest.fn(async () => [
      {
        statusCounts: [{ booked: 1, checked_in: 1, in_consultation: 0, completed: 0, cancelled: 0, no_show: 0, total: 2 }],
        flowStageCounts: [{ waiting: 1, consultation: 0, lab: 0, pharmacy: 0, billing: 0, done: 0, total: 1 }],
        waitingOver30Min: [{ count: 1 }],
      },
    ]),
  };
});

jest.mock('../models/Bed', () => {
  const actual = jest.requireActual('../models/Bed');
  return {
    BED_STATUSES: actual.BED_STATUSES,
    MANUAL_BED_STATUSES: actual.MANUAL_BED_STATUSES,
    CLEANING_TOO_LONG_MS: actual.CLEANING_TOO_LONG_MS,
    find: jest.fn((filter = {}) =>
      makeQuery(({ sortArg, populates }) => {
        let items = mockStore.beds.filter((b) => matchesFilter(b, filter));
        items = sortItems(items, sortArg);
        return items.map((item) => {
          const wrapped = wrapDoc('beds', item);
          populates.forEach((p) => resolvePopulate(wrapped, p));
          return wrapped;
        });
      })
    ),
    findById: jest.fn((id) =>
      makeQuery(() => {
        const found = mockStore.beds.find((b) => String(b._id) === String(id));
        return wrapDoc('beds', found);
      })
    ),
    aggregate: jest.fn(async () => [
      { available: 1, occupied: 1, cleaning: 1, reserved: 0, total: 3, occupancyPercentage: 33.33 },
    ]),
  };
});

jest.mock('../models/Admission', () => ({
  create: jest.fn(async (data) => {
    const now = new Date();
    const doc = {
      _id: new mockMongoose.Types.ObjectId(),
      admitDate: now,
      expectedDischargeDate: null,
      dischargeDate: null,
      diagnosis: '',
      isHighRisk: false,
      dischargeNotes: '',
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    mockStore.admissions.push(doc);
    return wrapDoc('admissions', doc);
  }),
  findOne: jest.fn((filter = {}) =>
    makeQuery(() => {
      const found = mockStore.admissions.find((a) => matchesFilter(a, filter));
      return wrapDoc('admissions', found);
    })
  ),
  findById: jest.fn((id) =>
    makeQuery(() => {
      const found = mockStore.admissions.find((a) => String(a._id) === String(id));
      return wrapDoc('admissions', found);
    })
  ),
  find: jest.fn((filter = {}) =>
    makeQuery(({ sortArg, skipVal, limitVal, populates }) => {
      let items = mockStore.admissions.filter((a) => matchesFilter(a, filter));
      items = sortItems(items, sortArg);
      if (skipVal) items = items.slice(skipVal);
      if (limitVal !== null) items = items.slice(0, limitVal);
      return items.map((item) => {
        const wrapped = wrapDoc('admissions', item);
        populates.forEach((p) => resolvePopulate(wrapped, p));
        return wrapped;
      });
    })
  ),
  countDocuments: jest.fn(async (filter = {}) => {
    return mockStore.admissions.filter((a) => matchesFilter(a, filter)).length;
  }),
  deleteOne: jest.fn(async (filter = {}) => {
    mockStore.admissions = mockStore.admissions.filter((a) => !matchesFilter(a, filter));
  }),
  aggregate: jest.fn(async () => [
    { admissionsToday: [{ count: 1 }], dischargesToday: [{ count: 1 }] },
  ]),
}));

jest.mock('../models/FollowUp', () => {
  const actual = jest.requireActual('../models/FollowUp');
  return {
    FOLLOW_UP_PRIORITIES: actual.FOLLOW_UP_PRIORITIES,
    FOLLOW_UP_STATUSES: actual.FOLLOW_UP_STATUSES,
    FOLLOW_UP_OUTCOMES: actual.FOLLOW_UP_OUTCOMES,
    create: jest.fn(async (data) => {
      const now = new Date();
      const doc = {
        _id: new mockMongoose.Types.ObjectId(),
        isHighRisk: false,
        priority: 'medium',
        status: 'pending',
        attempts: [],
        nextCallDate: null,
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      mockStore.followUps.push(doc);
      return wrapDoc('followUps', doc);
    }),
    findById: jest.fn((id) =>
      makeQuery(() => {
        const found = mockStore.followUps.find((f) => String(f._id) === String(id));
        return wrapDoc('followUps', found);
      })
    ),
    find: jest.fn((filter = {}) =>
      makeQuery(({ sortArg, skipVal, limitVal, populates }) => {
        let items = mockStore.followUps.filter((f) => matchesFilter(f, filter));
        items = sortItems(items, sortArg);
        if (skipVal) items = items.slice(skipVal);
        if (limitVal !== null) items = items.slice(0, limitVal);
        return items.map((item) => {
          const wrapped = wrapDoc('followUps', item);
          populates.forEach((p) => resolvePopulate(wrapped, p));
          return wrapped;
        });
      })
    ),
    countDocuments: jest.fn(async (filter = {}) => {
      return mockStore.followUps.filter((f) => matchesFilter(f, filter)).length;
    }),
    aggregate: jest.fn(async (pipeline) => {
      const isAnalytics = Array.isArray(pipeline) && pipeline[0] && pipeline[0].$facet;
      if (isAnalytics) {
        return [
          {
            overview: [
              {
                totalFollowUps: 4,
                counts: { pending: 1, called: 1, reached: 1, not_reachable: 1, completed: 0 },
                reachedPercentage: 25,
                notReachablePercentage: 25,
                completedPercentage: 0,
              },
            ],
            attemptsToReach: [{ averageAttemptsBeforeReached: 2, sampleSize: 1 }],
          },
        ];
      }
      return [{ overdueCount: 1, dueTodayCount: 1, dueWithin3DaysCount: 1, criticalCount: 1 }];
    }),
  };
});

jest.mock('../models/AuditLog', () => ({
  create: jest.fn(async (entry) => {
    const doc = { _id: new mockMongoose.Types.ObjectId(), ...entry };
    mockStore.auditLogs.push(doc);
    return doc;
  }),
}));

jest.mock('../utils/generateTokenNumber', () => ({
  generateTokenNumber: jest.fn(async (doctorId, dateTime) => {
    const dayKey = new Date(dateTime).toISOString().slice(0, 10);
    const key = `${String(doctorId)}_${dayKey}`;
    mockStore.tokenCounters[key] = (mockStore.tokenCounters[key] || 0) + 1;
    return mockStore.tokenCounters[key];
  }),
}));

const app = require('../server');
const AuditLog = require('../models/AuditLog');

describe('HMS Phase 2 APIs (Appointments, Beds, Admissions, Follow-Ups, Dashboard)', () => {
  let adminToken;
  let receptionistToken;
  let doctorToken;
  let nurseToken;
  let pharmacistToken;

  let doctorUser;
  let patient1;
  let patient2;
  let bedAvailable1;
  let bedAvailable2;
  let bedCleaningOld;

  beforeAll(async () => {
    const passwordHash = await mockBcrypt.hash('Demo@1234', 10);
    const now = new Date();

    const adminUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Admin User',
      email: 'admin@hms.demo',
      passwordHash,
      role: 'admin',
      isActive: true,
    };
    const receptionistUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Receptionist User',
      email: 'receptionist@hms.demo',
      passwordHash,
      role: 'receptionist',
      isActive: true,
    };
    doctorUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Dr. Demo',
      email: 'doctor@hms.demo',
      passwordHash,
      role: 'doctor',
      isActive: true,
    };
    const nurseUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Nurse Demo',
      email: 'nurse@hms.demo',
      passwordHash,
      role: 'nurse',
      isActive: true,
    };
    const pharmacistUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Pharmacist Demo',
      email: 'pharmacist@hms.demo',
      passwordHash,
      role: 'pharmacist',
      isActive: true,
    };

    mockStore.users.push(adminUser, receptionistUser, doctorUser, nurseUser, pharmacistUser);

    patient1 = {
      _id: new mockMongoose.Types.ObjectId(),
      uhid: 'HMS-2026-000001',
      name: 'Test Patient One',
      age: 40,
      gender: 'male',
      phone: '555-010-1001',
      isDeleted: false,
    };
    patient2 = {
      _id: new mockMongoose.Types.ObjectId(),
      uhid: 'HMS-2026-000002',
      name: 'Test Patient Two',
      age: 35,
      gender: 'female',
      phone: '555-010-1002',
      isDeleted: false,
    };
    mockStore.patients.push(patient1, patient2);

    bedAvailable1 = {
      _id: new mockMongoose.Types.ObjectId(),
      ward: 'General Ward',
      bedNumber: 'GEN-01',
      status: 'available',
      currentAdmission: null,
      statusChangedAt: now,
    };
    bedAvailable2 = {
      _id: new mockMongoose.Types.ObjectId(),
      ward: 'General Ward',
      bedNumber: 'GEN-02',
      status: 'available',
      currentAdmission: null,
      statusChangedAt: now,
    };
    bedCleaningOld = {
      _id: new mockMongoose.Types.ObjectId(),
      ward: 'ICU',
      bedNumber: 'ICU-01',
      status: 'cleaning',
      currentAdmission: null,
      statusChangedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000),
    };
    mockStore.beds.push(bedAvailable1, bedAvailable2, bedCleaningOld);

    const loginAs = async (email) => {
      const res = await request(app).post('/api/auth/login').send({ email, password: 'Demo@1234' });
      return res.body.token;
    };

    adminToken = await loginAs('admin@hms.demo');
    receptionistToken = await loginAs('receptionist@hms.demo');
    doctorToken = await loginAs('doctor@hms.demo');
    nurseToken = await loginAs('nurse@hms.demo');
    pharmacistToken = await loginAs('pharmacist@hms.demo');
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Appointments & Live Patient Flow', () => {
    let appointmentId;
    const slotTime = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 10, 30, 0));

    test('books an appointment with auto-generated tokenNumber and rejects double-booking', async () => {
      const bookRes = await request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patient: String(patient1._id),
          doctor: String(doctorUser._id),
          dateTime: slotTime.toISOString(),
          reason: 'Routine checkup',
        });

      expect(bookRes.status).toBe(201);
      expect(bookRes.body.success).toBe(true);
      expect(bookRes.body.data.tokenNumber).toBe(1);
      expect(bookRes.body.data.status).toBe('booked');
      appointmentId = bookRes.body.data._id;

      // Double-booking same doctor at exact same dateTime fails with 409
      const doubleRes = await request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patient: String(patient2._id),
          doctor: String(doctorUser._id),
          dateTime: slotTime.toISOString(),
          reason: 'Conflicting slot',
        });

      expect(doubleRes.status).toBe(409);
      expect(doubleRes.body.success).toBe(false);
      expect(doubleRes.body.message).toMatch(/already has an appointment booked/i);
    });

    test('rejects invalid appointment status transitions with clear message', async () => {
      const invalidRes = await request(app)
        .patch(`/api/appointments/${appointmentId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.success).toBe(false);
      expect(invalidRes.body.message).toMatch(/invalid status transition from 'booked' to 'completed'/i);
    });

    test('enforces role-specific status permissions and updates live patient flow stages', async () => {
      // Doctor cannot perform check-in
      const docCheckIn = await request(app)
        .patch(`/api/appointments/${appointmentId}/status`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ status: 'checked_in' });
      expect(docCheckIn.status).toBe(403);

      // Receptionist checks in patient
      const checkInRes = await request(app)
        .patch(`/api/appointments/${appointmentId}/status`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ status: 'checked_in' });
      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.data.status).toBe('checked_in');
      expect(checkInRes.body.data.checkedInAt).toBeTruthy();
      expect(checkInRes.body.data.stageHistory).toHaveLength(1);

      // Receptionist cannot move to in_consultation
      const recConsult = await request(app)
        .patch(`/api/appointments/${appointmentId}/status`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ status: 'in_consultation' });
      expect(recConsult.status).toBe(403);

      // Doctor moves to in_consultation
      const consultRes = await request(app)
        .patch(`/api/appointments/${appointmentId}/status`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ status: 'in_consultation' });
      expect(consultRes.status).toBe(200);
      expect(consultRes.body.data.flowStage).toBe('consultation');
      expect(consultRes.body.data.stageHistory).toHaveLength(2);

      // Move stage to lab
      const stageRes = await request(app)
        .patch(`/api/appointments/${appointmentId}/stage`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ flowStage: 'lab' });
      expect(stageRes.status).toBe(200);
      expect(stageRes.body.data.flowStage).toBe('lab');
      expect(stageRes.body.data.stageHistory).toHaveLength(3);

      // Flow endpoint groups today's patients by flowStage with minutesInStage
      const flowRes = await request(app)
        .get('/api/appointments/flow')
        .set('Authorization', `Bearer ${receptionistToken}`);
      expect(flowRes.status).toBe(200);
      expect(flowRes.body.data.lab).toHaveLength(1);
      expect(typeof flowRes.body.data.lab[0].minutesInStage).toBe('number');
    });
  });

  describe('Bed Board, Admissions & Discharge', () => {
    let admissionId;

    test('GET /api/beds groups by ward and flags cleaningTooLong > 2 hours', async () => {
      const res = await request(app)
        .get('/api/beds')
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const icuWard = res.body.data.find((w) => w.ward === 'ICU');
      expect(icuWard).toBeDefined();
      expect(icuWard.beds[0].cleaningTooLong).toBe(true);
    });

    test('PATCH /api/beds/:id/status rejects setting bed to occupied manually', async () => {
      const res = await request(app)
        .patch(`/api/beds/${bedAvailable1._id}/status`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ status: 'occupied' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/cannot be set to 'occupied' manually/i);
    });

    test('admits patient to available bed and fails when admitting another patient to occupied bed', async () => {
      const admitRes = await request(app)
        .post('/api/admissions')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          patient: String(patient1._id),
          bed: String(bedAvailable1._id),
          diagnosis: 'Observation',
          isHighRisk: true,
          expectedDischargeDate: new Date(Date.now() + 86400000).toISOString(),
        });

      expect(admitRes.status).toBe(201);
      expect(admitRes.body.success).toBe(true);
      admissionId = admitRes.body.data._id;

      // Bed should now be occupied
      const updatedBed = mockStore.beds.find((b) => String(b._id) === String(bedAvailable1._id));
      expect(updatedBed.status).toBe('occupied');

      // Admitting patient2 to the same occupied bed fails
      const failRes = await request(app)
        .post('/api/admissions')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          patient: String(patient2._id),
          bed: String(bedAvailable1._id),
        });

      expect(failRes.status).toBe(409);
      expect(failRes.body.success).toBe(false);
      expect(failRes.body.message).toMatch(/not available/i);
    });

    test('GET /api/beds/forecast returns expected free beds per day', async () => {
      const res = await request(app)
        .get('/api/beds/forecast?days=3')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.data[1].expectedFreeBeds).toBeGreaterThanOrEqual(1);
    });

    test('POST /api/admissions/:id/discharge sets dischargeDate, bed to cleaning, and creates FollowUp', async () => {
      const followUpDue = new Date().toISOString();
      const res = await request(app)
        .post(`/api/admissions/${admissionId}/discharge`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          diagnosis: 'Recovered - Cardiac Monitoring',
          isHighRisk: true,
          followUpDueDate: followUpDue,
          dischargeNotes: 'Continue medication for 7 days',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.admission.dischargeDate).toBeTruthy();
      expect(res.body.data.bed.status).toBe('cleaning');
      expect(res.body.data.bed.currentAdmission).toBeNull();
      expect(res.body.data.followUp).toBeTruthy();
      expect(res.body.data.followUp.isHighRisk).toBe(true);
      expect(res.body.data.followUp.status).toBe('pending');
    });
  });

  describe('Follow-Up Tracker & Role Denial', () => {
    let followUpId;

    beforeAll(() => {
      const overdueHighRisk = {
        _id: new mockMongoose.Types.ObjectId(),
        patient: patient2._id,
        admission: new mockMongoose.Types.ObjectId(),
        dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        isHighRisk: true,
        priority: 'critical',
        status: 'pending',
        attempts: [],
        nextCallDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockStore.followUps.push(overdueHighRisk);
      followUpId = String(overdueHighRisk._id);
    });

    test('GET /api/followups/priority sorts items by priority score descending', async () => {
      const res = await request(app)
        .get('/api/followups/priority')
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data[0].score).toBeGreaterThanOrEqual(res.body.data[1].score);
      expect(res.body.data[0].patientName).toBeTruthy();
      expect(res.body.data[0].patientPhone).toBeTruthy();
      expect(typeof res.body.data[0].daysOverdue).toBe('number');
    });

    test('pharmacist cannot record follow-up calls (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${pharmacistToken}`)
        .send({ outcome: 'no_answer', note: 'Attempt by unauthorized role' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/access denied/i);
    });

    test('recording callback attempts updates status (called -> not_reachable -> rescheduled -> reached) and logs audit', async () => {
      // 1st failed attempt -> called
      const a1 = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ outcome: 'no_answer', note: 'Call 1 no answer' });
      expect(a1.status).toBe(200);
      expect(a1.body.data.status).toBe('called');
      expect(AuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'RECORD_FOLLOWUP_ATTEMPT', resource: 'followup' })
      );

      // 2nd failed attempt -> still called
      const a2 = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ outcome: 'no_answer', note: 'Call 2 no answer' });
      expect(a2.status).toBe(200);
      expect(a2.body.data.status).toBe('called');

      // 3rd failed attempt -> not_reachable
      const a3 = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ outcome: 'wrong_number', note: 'Call 3 wrong number' });
      expect(a3.status).toBe(200);
      expect(a3.body.data.status).toBe('not_reachable');

      // Rescheduled -> pending with updated dueDate & nextCallDate
      const nextDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      const a4 = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ outcome: 'rescheduled', newDueDate: nextDate, note: 'Updated number from relative' });
      expect(a4.status).toBe(200);
      expect(a4.body.data.status).toBe('pending');
      expect(a4.body.data.nextCallDate).toBeTruthy();

      // Reached -> reached
      const a5 = await request(app)
        .post(`/api/followups/${followUpId}/attempts`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ outcome: 'reached', note: 'Patient doing well' });
      expect(a5.status).toBe(200);
      expect(a5.body.data.status).toBe('reached');
    });
  });

  describe('Dashboard Summary & Follow-Up Analytics', () => {
    test('GET /api/dashboard/summary and /api/dashboard/followup-analytics return aggregated data', async () => {
      const summaryRes = await request(app)
        .get('/api/dashboard/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.data.todayAppointments).toBeDefined();
      expect(summaryRes.body.data.patientFlow.waitingOver30Min).toBe(1);
      expect(summaryRes.body.data.beds.occupancyPercentage).toBe(33.33);
      expect(summaryRes.body.data.followUps.criticalCount).toBe(1);

      const analyticsRes = await request(app)
        .get('/api/dashboard/followup-analytics')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(analyticsRes.status).toBe(200);
      expect(analyticsRes.body.data.reachedPercentage).toBe(25);
      expect(analyticsRes.body.data.averageAttemptsBeforeReached).toBe(2);
    });
  });
});
