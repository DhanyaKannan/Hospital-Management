import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createPatient,
  deletePatient,
  fetchPatients,
  updatePatient,
} from '../api/endpoints';
import { extractApiError } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../components/Toast';
import DataTable from '../components/DataTable';
import Modal, { ConfirmModal } from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { canCreateOrEditPatient, canDeletePatient } from '../utils/roles';
import { formatDate } from '../utils/formatDate';
import './Patients.css';

const BLOOD_GROUPS = ['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['male', 'female', 'other'];

const EMPTY_FORM = {
  name: '',
  age: '',
  gender: 'male',
  phone: '',
  bloodGroup: 'Unknown',
  address: '',
  emergencyContactName: '',
  emergencyContactRelation: '',
  emergencyContactPhone: '',
  clinicalNotes: '',
};

const Patients = () => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const allowEdit = canCreateOrEditPatient(user?.role);
  const allowDelete = canDeletePatient(user?.role);
  const isAdmin = user?.role === 'admin';

  const [patients, setPatients] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 10, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 350);
  const [page, setPage] = useState(1);

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formBannerError, setFormBannerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delete confirmation state
  const [patientToDelete, setPatientToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPatients({
        search: debouncedSearch.trim() || undefined,
        page,
        limit: 10,
      });
      setPatients(res.data?.data || []);
      setPagination(res.data?.pagination || { total: 0, page: 1, limit: 10, pages: 1 });
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to load patients');
      toast.error(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, toast]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const openAddModal = () => {
    setEditingPatient(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormBannerError('');
    setModalOpen(true);
  };

  const openEditModal = (patient, e) => {
    if (e) e.stopPropagation();
    setEditingPatient(patient);
    setForm({
      name: patient.name || '',
      age: patient.age ?? '',
      gender: patient.gender || 'male',
      phone: patient.phone || '',
      bloodGroup: patient.bloodGroup || 'Unknown',
      address: patient.address || '',
      emergencyContactName: patient.emergencyContact?.name || '',
      emergencyContactRelation: patient.emergencyContact?.relation || '',
      emergencyContactPhone: patient.emergencyContact?.phone || '',
      clinicalNotes: patient.clinicalNotes || '',
    });
    setFieldErrors({});
    setFormBannerError('');
    setModalOpen(true);
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSavePatient = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormBannerError('');

    const payload = {
      name: form.name.trim(),
      age: form.age === '' ? '' : Number(form.age),
      gender: form.gender,
      phone: form.phone.trim(),
      bloodGroup: form.bloodGroup,
      address: form.address.trim(),
      emergencyContact: {
        name: form.emergencyContactName.trim(),
        relation: form.emergencyContactRelation.trim(),
        phone: form.emergencyContactPhone.trim(),
      },
    };

    if (isAdmin) {
      payload.clinicalNotes = form.clinicalNotes.trim();
    }

    try {
      if (editingPatient) {
        await updatePatient(editingPatient._id, payload);
        toast.success(`Updated patient ${payload.name}`);
      } else {
        await createPatient(payload);
        toast.success(`Registered patient ${payload.name}`);
      }
      setModalOpen(false);
      await loadPatients();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to save patient');
      setFieldErrors(parsed.fieldErrors);
      setFormBannerError(parsed.message);
      toast.error(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!patientToDelete) return;
    setDeleting(true);
    try {
      await deletePatient(patientToDelete._id);
      toast.success(`Deleted patient ${patientToDelete.name}`);
      setPatientToDelete(null);
      await loadPatients();
    } catch (err) {
      const parsed = extractApiError(err, 'Failed to delete patient');
      toast.error(parsed.message);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'uhid',
      header: 'UHID',
      render: (row) => <span className="uhid-code">{row.uhid}</span>,
    },
    {
      key: 'name',
      header: 'Patient Name',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.name}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {row.age} yrs • {row.gender}
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => row.phone || '—',
    },
    {
      key: 'bloodGroup',
      header: 'Blood Group',
      render: (row) => <StatusBadge status="info" label={row.bloodGroup || 'Unknown'} />,
    },
    {
      key: 'createdAt',
      header: 'Registered',
      render: (row) => formatDate(row.createdAt),
    },
    ...(allowEdit || allowDelete
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (row) => (
              <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                {allowEdit && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={(e) => openEditModal(row, e)}
                  >
                    Edit
                  </button>
                )}
                {allowDelete && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPatientToDelete(row);
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="patients-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Patients Directory</h1>
          <p className="page-subtitle">
            Search patients by name, phone, or UHID. Click any row to open the patient profile.
          </p>
        </div>
        {allowEdit && (
          <button type="button" className="btn btn-primary" onClick={openAddModal}>
            + Register Patient
          </button>
        )}
      </div>

      <div className="hms-card">
        <div className="patients-toolbar">
          <div className="search-input-wrap">
            <span className="search-icon" aria-hidden="true">
              🔍
            </span>
            <input
              type="search"
              className="form-input search-input"
              placeholder="Search by name, phone, or UHID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <span className="patients-count-label">
            {pagination.total} patient{pagination.total === 1 ? '' : 's'}
          </span>
        </div>

        <DataTable
          columns={columns}
          data={patients}
          loading={loading}
          onRowClick={(row) => navigate(`/patients/${row._id}`)}
          emptyTitle="No matching patients"
          emptyDescription={
            debouncedSearch
              ? 'Try clearing your search query or checking the UHID.'
              : 'Register a patient to get started.'
          }
          pagination={pagination}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Patient Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPatient ? `Edit Patient (${editingPatient.uhid})` : 'Register New Patient'}
        subtitle={
          editingPatient
            ? 'Update demographic and contact details'
            : 'UHID will be automatically generated upon registration'
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="patient-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : editingPatient
                  ? 'Save Changes'
                  : 'Register Patient'}
            </button>
          </>
        }
      >
        {formBannerError && (
          <div className="modal-error-banner" role="alert">
            {formBannerError}
          </div>
        )}

        <form id="patient-form" onSubmit={handleSavePatient} className="form-grid" noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="p-name">
              Full Name <span className="required">*</span>
            </label>
            <input
              id="p-name"
              type="text"
              className={`form-input ${fieldErrors.name ? 'is-error' : ''}`}
              value={form.name}
              onChange={(e) => handleFieldChange('name', e.target.value)}
              placeholder="e.g. Aarav Sharma"
            />
            {fieldErrors.name && <span className="form-error">{fieldErrors.name}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="p-phone">
              Phone Number <span className="required">*</span>
            </label>
            <input
              id="p-phone"
              type="text"
              className={`form-input ${fieldErrors.phone ? 'is-error' : ''}`}
              value={form.phone}
              onChange={(e) => handleFieldChange('phone', e.target.value)}
              placeholder="e.g. 555-010-1234"
            />
            {fieldErrors.phone && <span className="form-error">{fieldErrors.phone}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="p-age">
              Age <span className="required">*</span>
            </label>
            <input
              id="p-age"
              type="number"
              min={0}
              max={150}
              className={`form-input ${fieldErrors.age ? 'is-error' : ''}`}
              value={form.age}
              onChange={(e) => handleFieldChange('age', e.target.value)}
              placeholder="Years"
            />
            {fieldErrors.age && <span className="form-error">{fieldErrors.age}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="p-gender">
              Gender <span className="required">*</span>
            </label>
            <select
              id="p-gender"
              className={`form-select ${fieldErrors.gender ? 'is-error' : ''}`}
              value={form.gender}
              onChange={(e) => handleFieldChange('gender', e.target.value)}
            >
              {GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g.charAt(0).toUpperCase() + g.slice(1)}
                </option>
              ))}
            </select>
            {fieldErrors.gender && <span className="form-error">{fieldErrors.gender}</span>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="p-blood">
              Blood Group
            </label>
            <select
              id="p-blood"
              className={`form-select ${fieldErrors.bloodGroup ? 'is-error' : ''}`}
              value={form.bloodGroup}
              onChange={(e) => handleFieldChange('bloodGroup', e.target.value)}
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </select>
            {fieldErrors.bloodGroup && (
              <span className="form-error">{fieldErrors.bloodGroup}</span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="p-address">
              Address
            </label>
            <input
              id="p-address"
              type="text"
              className={`form-input ${fieldErrors.address ? 'is-error' : ''}`}
              value={form.address}
              onChange={(e) => handleFieldChange('address', e.target.value)}
              placeholder="Street, City"
            />
            {fieldErrors.address && <span className="form-error">{fieldErrors.address}</span>}
          </div>

          <div className="form-section-divider full-width">Emergency Contact</div>

          <div className="form-group">
            <label className="form-label" htmlFor="ec-name">
              Contact Name
            </label>
            <input
              id="ec-name"
              type="text"
              className="form-input"
              value={form.emergencyContactName}
              onChange={(e) => handleFieldChange('emergencyContactName', e.target.value)}
              placeholder="Full name"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="ec-relation">
              Relation
            </label>
            <input
              id="ec-relation"
              type="text"
              className="form-input"
              value={form.emergencyContactRelation}
              onChange={(e) => handleFieldChange('emergencyContactRelation', e.target.value)}
              placeholder="e.g. Spouse, Parent"
            />
          </div>

          <div className="form-group full-width">
            <label className="form-label" htmlFor="ec-phone">
              Emergency Contact Phone
            </label>
            <input
              id="ec-phone"
              type="text"
              className={`form-input ${fieldErrors['emergencyContact.phone'] ? 'is-error' : ''}`}
              value={form.emergencyContactPhone}
              onChange={(e) => handleFieldChange('emergencyContactPhone', e.target.value)}
              placeholder="e.g. 555-020-1234"
            />
            {fieldErrors['emergencyContact.phone'] && (
              <span className="form-error">{fieldErrors['emergencyContact.phone']}</span>
            )}
          </div>

          {isAdmin && (
            <div className="form-group full-width">
              <label className="form-label" htmlFor="p-notes">
                Clinical Notes (Admin Only)
              </label>
              <textarea
                id="p-notes"
                rows={3}
                className="form-textarea"
                value={form.clinicalNotes}
                onChange={(e) => handleFieldChange('clinicalNotes', e.target.value)}
                placeholder="Allergies, chronic conditions, or special instructions..."
              />
            </div>
          )}
        </form>
      </Modal>

      {/* Soft Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(patientToDelete)}
        onClose={() => setPatientToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Patient Record"
        message={`Are you sure you want to soft-delete ${patientToDelete?.name} (${patientToDelete?.uhid})? The record will be hidden from active searches.`}
        confirmText="Delete Patient"
        confirmVariant="danger"
        loading={deleting}
      />
    </div>
  );
};

export default Patients;
