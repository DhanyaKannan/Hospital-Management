const request = require('supertest');
const mockBcrypt = require('bcryptjs');
const mockMongoose = require('mongoose');

// Set test environment variables before importing app
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_for_hms_suite';
process.env.JWT_EXPIRES_IN = '1d';

// In-memory stores backing mocked Mongoose models
const mockStore = {
  users: [],
  patients: [],
  auditLogs: [],
  uhidSeq: 0,
};

const mockMakeThenableQuery = (resolver) => {
  const state = { sortArg: null, skipVal: 0, limitVal: null, selectArg: null };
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

const mockMatchesFilter = (doc, filter = {}) => {
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(val)) {
      const anyMatch = val.some((subFilter) => mockMatchesFilter(doc, subFilter));
      if (!anyMatch) return false;
    } else if (val instanceof RegExp) {
      if (!val.test(String(doc[key] || ''))) return false;
    } else if (key === '_id') {
      if (String(doc._id) !== String(val)) return false;
    } else if (doc[key] !== val) {
      return false;
    }
  }
  return true;
};

const mockWrapUserDoc = (raw, selectArg) => {
  if (!raw) return null;
  const copy = { ...raw };
  if (selectArg !== '+passwordHash') {
    delete copy.passwordHash;
  }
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

const mockWrapPatientDoc = (raw) => {
  if (!raw) return null;
  const doc = {
    ...raw,
    toObject() {
      const out = { ...this };
      delete out.toObject;
      delete out.save;
      return out;
    },
    async save() {
      const idx = mockStore.patients.findIndex((p) => String(p._id) === String(this._id));
      const updated = { ...this, updatedAt: new Date() };
      delete updated.toObject;
      delete updated.save;
      if (idx !== -1) {
        mockStore.patients[idx] = updated;
      }
      return this;
    },
  };
  return doc;
};

jest.mock('../models/User', () => {
  const ROLES = ['admin', 'receptionist', 'doctor', 'nurse', 'pharmacist', 'lab'];
  return {
    ROLES,
    findOne: jest.fn((filter) =>
      mockMakeThenableQuery(({ selectArg }) => {
        const found = mockStore.users.find((u) => mockMatchesFilter(u, filter));
        return mockWrapUserDoc(found, selectArg);
      })
    ),
    findById: jest.fn((id) =>
      mockMakeThenableQuery(({ selectArg }) => {
        const found = mockStore.users.find((u) => String(u._id) === String(id));
        return mockWrapUserDoc(found, selectArg);
      })
    ),
    create: jest.fn(async (data) => {
      const now = new Date();
      const doc = {
        _id: new mockMongoose.Types.ObjectId(),
        isActive: true,
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      mockStore.users.push(doc);
      return mockWrapUserDoc(doc, '-passwordHash');
    }),
    find: jest.fn((filter = {}) =>
      mockMakeThenableQuery(({ skipVal, limitVal, selectArg }) => {
        let items = mockStore.users.filter((u) => mockMatchesFilter(u, filter));
        if (skipVal) items = items.slice(skipVal);
        if (limitVal !== null) items = items.slice(0, limitVal);
        return items.map((u) => mockWrapUserDoc(u, selectArg));
      })
    ),
    countDocuments: jest.fn(async (filter = {}) => {
      return mockStore.users.filter((u) => mockMatchesFilter(u, filter)).length;
    }),
  };
});

jest.mock('../models/Patient', () => {
  const GENDERS = ['male', 'female', 'other'];
  const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
  return {
    GENDERS,
    BLOOD_GROUPS,
    create: jest.fn(async (data) => {
      const now = new Date();
      const doc = {
        _id: new mockMongoose.Types.ObjectId(),
        address: '',
        bloodGroup: 'Unknown',
        emergencyContact: {},
        clinicalNotes: '',
        isDeleted: false,
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      mockStore.patients.push(doc);
      return mockWrapPatientDoc(doc);
    }),
    find: jest.fn((filter = {}) =>
      mockMakeThenableQuery(({ skipVal, limitVal }) => {
        let items = mockStore.patients.filter((p) => mockMatchesFilter(p, filter));
        items = [...items].sort((a, b) => b.createdAt - a.createdAt);
        if (skipVal) items = items.slice(skipVal);
        if (limitVal !== null) items = items.slice(0, limitVal);
        return items.map(mockWrapPatientDoc);
      })
    ),
    countDocuments: jest.fn(async (filter = {}) => {
      return mockStore.patients.filter((p) => mockMatchesFilter(p, filter)).length;
    }),
    findOne: jest.fn(async (filter = {}) => {
      const found = mockStore.patients.find((p) => mockMatchesFilter(p, filter));
      return mockWrapPatientDoc(found);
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

jest.mock('../utils/generateUHID', () => {
  const actual = jest.requireActual('../utils/generateUHID');
  return {
    ...actual,
    generateUHID: jest.fn(async (year = new Date().getFullYear()) => {
      mockStore.uhidSeq += 1;
      return actual.formatUHID(year, mockStore.uhidSeq);
    }),
  };
});

const app = require('../server');
const AuditLog = require('../models/AuditLog');
const { formatUHID, parseUHIDSequence } = require('../utils/generateUHID');

describe('HMS Backend API Foundation', () => {
  let adminUser;
  let receptionistUser;
  let pharmacistUser;
  let adminToken;
  let receptionistToken;
  let pharmacistToken;

  beforeAll(async () => {
    const passwordHash = await mockBcrypt.hash('Demo@1234', 10);

    adminUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Test Admin',
      email: 'admin@hms.demo',
      passwordHash,
      role: 'admin',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    receptionistUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Test Receptionist',
      email: 'receptionist@hms.demo',
      passwordHash,
      role: 'receptionist',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    pharmacistUser = {
      _id: new mockMongoose.Types.ObjectId(),
      name: 'Test Pharmacist',
      email: 'pharmacist@hms.demo',
      passwordHash,
      role: 'pharmacist',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockStore.users.push(adminUser, receptionistUser, pharmacistUser);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Health & UHID Utils', () => {
    test('GET /api/health returns 200 and service status', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/running/i);
    });

    test('formatUHID and parseUHIDSequence produce HMS-YYYY-000001 format', () => {
      const uhid = formatUHID(2026, 42);
      expect(uhid).toBe('HMS-2026-000042');
      expect(parseUHIDSequence(uhid)).toBe(42);
    });
  });

  describe('Authentication & Protected Routes', () => {
    test('POST /api/auth/login succeeds with valid credentials and never returns passwordHash', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@hms.demo', password: 'Demo@1234' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeTruthy();
      expect(res.body.expiresIn).toBe('1d');
      expect(res.body.user.email).toBe('admin@hms.demo');
      expect(res.body.user.role).toBe('admin');
      expect(res.body.user.passwordHash).toBeUndefined();

      adminToken = res.body.token;
      expect(AuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOGIN',
          resource: 'auth',
          user: adminUser._id,
        })
      );
    });

    test('POST /api/auth/login fails with wrong password (401)', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@hms.demo', password: 'WrongPassword!' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/invalid email or password/i);
    });

    test('GET /api/auth/me rejects requests without a token (401)', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    test('GET /api/auth/me returns current user when authenticated', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.email).toBe('admin@hms.demo');
      expect(res.body.user.passwordHash).toBeUndefined();
    });
  });

  describe('Role-Based Access Control', () => {
    beforeAll(async () => {
      const recLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'receptionist@hms.demo', password: 'Demo@1234' });
      receptionistToken = recLogin.body.token;

      const pharmLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'pharmacist@hms.demo', password: 'Demo@1234' });
      pharmacistToken = pharmLogin.body.token;
    });

    test('receptionist cannot create staff users (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          name: 'Unauthorized Staff',
          email: 'newdoc@hms.demo',
          password: 'Password@123',
          role: 'doctor',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/access denied/i);
    });

    test('admin can create a new staff user (201 Created)', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Dr. Jane Doe',
          email: 'jane.doe@hms.demo',
          password: 'Password@123',
          role: 'doctor',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe('jane.doe@hms.demo');
      expect(res.body.data.role).toBe('doctor');
      expect(res.body.data.passwordHash).toBeUndefined();
    });

    test('pharmacist cannot access patient registration routes (403 Forbidden)', async () => {
      const res = await request(app)
        .get('/api/patients')
        .set('Authorization', `Bearer ${pharmacistToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Patients Create, Search & Role Rules', () => {
    let createdPatientId;
    let createdPatientUhid;

    test('POST /api/patients validates required fields and returns 400 with errors', async () => {
      const res = await request(app)
        .post('/api/patients')
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ name: '', age: 200 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    test('POST /api/patients creates patient with auto-generated UHID and strips clinicalNotes for receptionist', async () => {
      const res = await request(app)
        .post('/api/patients')
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          name: 'Test Patient Kiran',
          age: 41,
          gender: 'male',
          phone: '555-019-1234',
          address: '42 Demo Park, Testville',
          bloodGroup: 'B+',
          clinicalNotes: 'Should not be stored or visible by receptionist',
          emergencyContact: {
            name: 'Meena Kiran',
            relation: 'Spouse',
            phone: '555-029-1234',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.uhid).toMatch(/^HMS-\d{4}-\d{6}$/);
      expect(res.body.data.name).toBe('Test Patient Kiran');
      expect(res.body.data.clinicalNotes).toBeUndefined();

      createdPatientId = res.body.data._id;
      createdPatientUhid = res.body.data.uhid;

      expect(AuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE_PATIENT',
          resource: 'patient',
        })
      );
    });

    test('GET /api/patients searches by name, phone, or UHID with pagination', async () => {
      // Create a second patient to verify search filtering
      await request(app)
        .post('/api/patients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Test Patient Sonia',
          age: 30,
          gender: 'female',
          phone: '555-019-9999',
          bloodGroup: 'O+',
        });

      const byName = await request(app)
        .get('/api/patients?search=Kiran&page=1&limit=10')
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(byName.status).toBe(200);
      expect(byName.body.success).toBe(true);
      expect(byName.body.data).toHaveLength(1);
      expect(byName.body.data[0].uhid).toBe(createdPatientUhid);
      expect(byName.body.pagination).toEqual({
        total: 1,
        page: 1,
        limit: 10,
        pages: 1,
      });

      const byUhid = await request(app)
        .get(`/api/patients?search=${createdPatientUhid}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(byUhid.status).toBe(200);
      expect(byUhid.body.data).toHaveLength(1);
      expect(byUhid.body.data[0]._id).toBe(String(createdPatientId));
    });

    test('GET /api/patients/:id and PUT /api/patients/:id work and log audit events', async () => {
      const viewRes = await request(app)
        .get(`/api/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(viewRes.status).toBe(200);
      expect(viewRes.body.data.uhid).toBe(createdPatientUhid);
      expect(viewRes.body.data.clinicalNotes).toBeUndefined();
      expect(AuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'VIEW_PATIENT',
          resource: 'patient',
        })
      );

      const updateRes = await request(app)
        .put(`/api/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ address: '99 Updated Demo Ave' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.address).toBe('99 Updated Demo Ave');
      expect(AuditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPDATE_PATIENT',
          resource: 'patient',
        })
      );
    });

    test('DELETE /api/patients/:id soft-deletes patient (admin only) and excludes from search', async () => {
      const denied = await request(app)
        .delete(`/api/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${receptionistToken}`);
      expect(denied.status).toBe(403);

      const deleted = await request(app)
        .delete(`/api/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body.success).toBe(true);

      const afterDeleteSearch = await request(app)
        .get('/api/patients?search=Kiran')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(afterDeleteSearch.status).toBe(200);
      expect(afterDeleteSearch.body.data).toHaveLength(0);
    });
  });
});
