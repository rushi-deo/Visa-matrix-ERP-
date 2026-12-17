import React, { useMemo, useState } from "react";
import { normalizeVisaType } from "../utils/visaType";

const createInitialState = (initialValues = {}) => ({
  customerId: initialValues.customerId ?? initialValues.customer_id ?? "",
  customerName: initialValues.customerName ?? initialValues.customer_name ?? initialValues.leadName ?? "",
  passportNumber: initialValues.passportNumber ?? initialValues.passport_number ?? "",
  email: initialValues.email ?? "",
  phone: initialValues.phone ?? "",
  destinationCountry:
    initialValues.destinationCountry ??
    initialValues.destination_country ??
    initialValues.interestedCountry ??
    "",
  visaType:
    normalizeVisaType(initialValues.visaType ?? initialValues.visa_type) ?? "",
  travelDate: initialValues.travelDate ?? initialValues.travel_date ?? "",
  agentAssigned:
    initialValues.agentAssigned ??
    initialValues.assignedAgent ??
    initialValues.assigned_to ??
    initialValues.agent_assigned ??
    "",
  assignedEmployeeId:
    initialValues.assignedEmployeeId ?? initialValues.assigned_to ?? "",
  leadSource: initialValues.leadSource ?? initialValues.lead_source ?? "",
});

export default function ApplicationForm({
  initialValues,
  countries = [],
  countryOptions = [],
  customerOptions,
  employeeOptions,
  visaTypeOptions = [],
  onCountryChange,
  onSubmit,
  submitLabel = "Submit",
  readOnly = false,
  showActions = true,
  showReset = true,
  footerActions = null,
}) {
  const [values, setValues] = useState(() => createInitialState(initialValues));
  const [errors, setErrors] = useState({});
  const hasCustomerOptions = Array.isArray(customerOptions);
  const hasEmployeeOptions = Array.isArray(employeeOptions);
  const availableCustomers = customerOptions ?? [];
  const availableEmployees = employeeOptions ?? [];

  const normalizedCountryOptions = useMemo(() => {
    const safeCountries = Array.isArray(countries) ? countries : [];
    const safeCountryOptions = Array.isArray(countryOptions) ? countryOptions : [];
    const finalCountries = safeCountries.length > 0 ? safeCountries : safeCountryOptions;
    const options = finalCountries
      .map((country) =>
        typeof country === "string"
          ? { id: null, code: country, name: country }
          : {
              id: country?.id ?? null,
              code:
                country?.id ??
                country?.code ??
                country?.country_code ??
                country?.name ??
                country?.country ??
                "",
              name:
                country?.country_name ??
                country?.name ??
                country?.country ??
                country?.code ??
                "",
            },
      )
      .filter((country) => country.code && country.name);

    if (
      values.destinationCountry &&
      !options.some(
        (country) =>
          country.code === values.destinationCountry ||
          country.name === values.destinationCountry,
      )
    ) {
      options.push({
        code: values.destinationCountry,
        name: values.destinationCountry,
      });
    }

    return options;
  }, [countries, countryOptions, values.destinationCountry]);

  const resolvedVisaTypeOptions = useMemo(() => {
    const safeVisaTypeOptions = Array.isArray(visaTypeOptions) ? visaTypeOptions : [];

    if (
      !values.visaType ||
      safeVisaTypeOptions.some(
        (option) =>
          (typeof option === "string" ? option : option.id) === values.visaType ||
          (typeof option === "string" ? option : option.visa_name ?? option.name) === values.visaType,
      )
    ) {
      return safeVisaTypeOptions;
    }

    return [...safeVisaTypeOptions, values.visaType];
  }, [values.visaType, visaTypeOptions]);

  const selectedCountryCode =
    normalizedCountryOptions.find(
      (country) =>
        country.code === values.destinationCountry ||
        country.name === values.destinationCountry,
    )?.code ?? values.destinationCountry;

  const handleChange = (event) => {
    const { name, value } = event.target;

    if (name === "customerId") {
      const customer = availableCustomers.find((option) => option.id === value);
      setValues((currentValues) => ({
        ...currentValues,
        customerId: value,
        customerName: customer?.full_name ?? customer?.name ?? "",
        email: customer?.email ?? "",
        phone: customer?.phone ?? "",
        passportNumber: customer?.passport_number ?? "",
      }));
      return;
    }
    if (name === "assignedEmployeeId") {
      const employee = availableEmployees.find((option) => option.id === value);
      setValues((currentValues) => ({
        ...currentValues,
        assignedEmployeeId: value,
        agentAssigned: employee?.fullName ?? "",
      }));
      return;
    }

    setValues((currentValues) => ({
      ...currentValues,
      [name]: value,
      ...(name === "destinationCountry" ? { visaType: "" } : {}),
    }));
    if (name === "destinationCountry") onCountryChange?.(value);
  };

  const validate = () => {
    const nextErrors = {};

    if (!values.customerName.trim()) {
      nextErrors.customerName = "Customer name is required.";
    }
    if (hasCustomerOptions && !values.customerId) {
      nextErrors.customerId = "Select an existing customer.";
    }

    if (!values.passportNumber.trim()) {
      nextErrors.passportNumber = "Passport number is required.";
    }

    if (!values.email.trim()) {
      nextErrors.email = "Email is required.";
    }

    if (!values.phone.trim()) {
      nextErrors.phone = "Phone is required.";
    }

    if (!values.destinationCountry) {
      nextErrors.destinationCountry = "Destination country is required.";
    }

    if (!values.visaType) {
      nextErrors.visaType = "Visa type is required.";
    }

    if (!values.travelDate) {
      nextErrors.travelDate = "Travel date is required.";
    }

    if (
      (hasEmployeeOptions && !values.assignedEmployeeId) ||
      (!hasEmployeeOptions && !values.agentAssigned)
    ) {
      nextErrors.agentAssigned = "Assigned agent is required.";
    }

    return nextErrors;
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    if (readOnly) {
      return;
    }

    const nextErrors = validate();

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    const selectedCountryName =
      normalizedCountryOptions.find((country) => country.code === values.destinationCountry)
        ?.name ?? values.destinationCountry;
    const selectedCountry = normalizedCountryOptions.find(
      (country) => country.code === values.destinationCountry,
    );
    const selectedVisaType = resolvedVisaTypeOptions.find(
      (option) =>
        (typeof option === "string" ? option : option.id) === values.visaType ||
        (typeof option === "string" ? option : option.visa_name ?? option.name) === values.visaType,
    );

    onSubmit?.({
      ...values,
      destinationCountry: selectedCountryName,
      countryId: selectedCountry?.id ?? values.destinationCountry,
      assignedEmployeeId: values.assignedEmployeeId,
      visaType:
        typeof selectedVisaType === "string"
          ? selectedVisaType
          : selectedVisaType?.visa_name ?? selectedVisaType?.name ?? values.visaType,
      visaTypeId:
        typeof selectedVisaType === "string"
          ? undefined
          : selectedVisaType?.id,
    });
  };

  const handleReset = () => {
    setValues(createInitialState(initialValues));
    setErrors({});
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-grid">
        <label className="field">
          <span>Customer Name</span>
          {hasCustomerOptions ? (
            <select
              disabled={readOnly}
              name="customerId"
              onChange={handleChange}
              value={values.customerId}
            >
              <option value="">Select an existing customer</option>
              {availableCustomers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.full_name ?? customer.name} ({customer.email})
                </option>
              ))}
            </select>
          ) : (
            <input
              disabled={readOnly}
              name="customerName"
              onChange={handleChange}
              placeholder="Enter customer name"
              type="text"
              value={values.customerName}
            />
          )}
          {errors.customerName || errors.customerId ? (
            <p className="form-error">{errors.customerName ?? errors.customerId}</p>
          ) : null}
        </label>

        <label className="field">
          <span>Passport Number</span>
          <input
            disabled={readOnly}
            name="passportNumber"
            onChange={handleChange}
            placeholder="Enter passport number"
            type="text"
            value={values.passportNumber}
          />
          {errors.passportNumber ? (
            <p className="form-error">{errors.passportNumber}</p>
          ) : null}
        </label>

        <label className="field">
          <span>Email</span>
          <input
            disabled={readOnly}
            name="email"
            onChange={handleChange}
            placeholder="Enter email"
            type="email"
            value={values.email}
          />
          {errors.email ? <p className="form-error">{errors.email}</p> : null}
        </label>

        <label className="field">
          <span>Phone</span>
          <input
            disabled={readOnly}
            name="phone"
            onChange={handleChange}
            placeholder="Enter phone"
            type="text"
            value={values.phone}
          />
          {errors.phone ? <p className="form-error">{errors.phone}</p> : null}
        </label>

        <label className="field">
          <span>Destination Country</span>
          <select
            disabled={readOnly}
            name="destinationCountry"
            onChange={handleChange}
            value={selectedCountryCode}
          >
            <option value="">Select country</option>
            {normalizedCountryOptions.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </select>
          {errors.destinationCountry ? (
            <p className="form-error">{errors.destinationCountry}</p>
          ) : null}
        </label>

        <label className="field">
          <span>Visa Type</span>
          <select
            disabled={readOnly}
            name="visaType"
            onChange={handleChange}
            value={values.visaType}
          >
            <option value="">Select visa type</option>
            {resolvedVisaTypeOptions.map((visaType) => {
              const value = typeof visaType === "string" ? visaType : visaType.id;
              const label =
                typeof visaType === "string"
                  ? visaType
                  : visaType.visa_name ?? visaType.name;
              return (
              <option key={value} value={value}>
                {label}
              </option>
              );
            })}
          </select>
          {errors.visaType ? <p className="form-error">{errors.visaType}</p> : null}
        </label>

        <label className="field">
          <span>Travel Date</span>
          <input
            disabled={readOnly}
            name="travelDate"
            onChange={handleChange}
            type="date"
            value={values.travelDate}
          />
          {errors.travelDate ? <p className="form-error">{errors.travelDate}</p> : null}
        </label>

        <label className="field">
          <span>Agent Assigned</span>
          {hasEmployeeOptions ? (
            <select
              disabled={readOnly}
              name="assignedEmployeeId"
              onChange={handleChange}
              value={values.assignedEmployeeId}
            >
              <option value="">Select an employee</option>
              {availableEmployees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName}
                </option>
              ))}
            </select>
          ) : (
            <input
              disabled={readOnly}
              name="agentAssigned"
              onChange={handleChange}
              placeholder="Enter assigned agent"
              type="text"
              value={values.agentAssigned}
            />
          )}
          {errors.agentAssigned ? (
            <p className="form-error">{errors.agentAssigned}</p>
          ) : null}
        </label>

        <label className="field field--full">
          <span>Lead Source</span>
          <input
            disabled={readOnly}
            name="leadSource"
            onChange={handleChange}
            placeholder="Enter lead source (e.g., Instagram, Referral, Walk-in)"
            type="text"
            value={values.leadSource}
          />
        </label>
      </div>

      {showActions || footerActions ? (
        <div className="form-actions">
          {showActions ? (
            <>
              <button className="primary-button" type="submit">
                {submitLabel}
              </button>
              {showReset ? (
                <button className="secondary-button" onClick={handleReset} type="button">
                  Reset
                </button>
              ) : null}
            </>
          ) : null}
          {footerActions}
        </div>
      ) : null}
    </form>
  );
}
