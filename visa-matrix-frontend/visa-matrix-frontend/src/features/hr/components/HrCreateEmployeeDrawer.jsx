import React, { useState } from "react";

const initialForm = {
  fullName: "",
  employeeCode: "",
  email: "",
  phone: "",
  dateOfJoining: "",
  departmentId: "",
  designation: "",
  reportingManagerId: "",
  branchId: "",
  roleId: "",
};

export default function HrCreateEmployeeDrawer({
  departments = [],
  managers = [],
  branches = [],
  roles = [],
  onClose,
  onCreate,
}) {
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const updateField = (field, value) => {
    setError("");
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onCreate(form);
      onClose();
    } catch (createError) {
      setError(createError.message ?? "Unable to invite employee.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="hr-drawer-overlay" role="presentation">
      <aside className="hr-drawer" aria-label="Create employee">
        <div className="modal-card__header">
          <div>
            <span className="page-header__eyebrow">Employee Account</span>
            <h3>Invite Employee</h3>
            <p>
              The employee will receive a secure activation invitation. Their
              account remains pending until they complete activation.
            </p>
          </div>
          <button className="secondary-button" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>

        <form className="hr-employee-form" onSubmit={handleSubmit}>
          <section className="panel">
            <div className="panel__header">
              <h3>Basic Details</h3>
            </div>
            <div className="form-grid">
              <label className="field">
                <span>Full Name</span>
                <input
                  required
                  value={form.fullName}
                  onChange={(event) => updateField("fullName", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Employee ID</span>
                <input
                  required
                  value={form.employeeCode}
                  onChange={(event) => updateField("employeeCode", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(event) => updateField("email", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Phone Number</span>
                <input
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Date of Joining</span>
                <input
                  required
                  type="date"
                  value={form.dateOfJoining}
                  onChange={(event) => updateField("dateOfJoining", event.target.value)}
                />
              </label>
              <label className="field">
                <span>Department</span>
                <select
                  required
                  value={form.departmentId}
                  onChange={(event) => updateField("departmentId", event.target.value)}
                >
                  <option value="">Select department</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field--full">
                <span>Designation</span>
                <input
                  required
                  value={form.designation}
                  onChange={(event) => updateField("designation", event.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="panel">
            <div className="panel__header">
              <h3>Reporting Structure</h3>
            </div>
            <div className="form-grid">
              <label className="field">
                <span>Reporting Manager</span>
                <select
                  value={form.reportingManagerId}
                  onChange={(event) =>
                    updateField("reportingManagerId", event.target.value)
                  }
                >
                  <option value="">No reporting manager</option>
                  {managers.map((manager) => (
                    <option key={manager.id} value={manager.id}>
                      {manager.label ?? manager.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Branch</span>
                <select
                  value={form.branchId}
                  onChange={(event) => updateField("branchId", event.target.value)}
                >
                  <option value="">Select branch</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field--full">
                <span>Role</span>
                <select
                  required
                  value={form.roleId}
                  onChange={(event) => updateField("roleId", event.target.value)}
                >
                  <option value="">Select role</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <p className="tag">Account status: pending invitation</p>
          {error ? <p className="form-error">{error}</p> : null}

          <div className="form-actions hr-drawer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? "Sending invitation..." : "Invite Employee"}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
