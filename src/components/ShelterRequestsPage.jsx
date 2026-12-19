import { useState } from 'react';
import RequestsTable from './RequestsTable';
import StatusStrip from './StatusStrip';
import useShelterRequests from '../hooks/useShelterRequests';
import { buildCreateRequestPayload } from '../services/transforms';

const ITEM_TYPES = [
  { value: 'BLANKET', label: 'Blankets' },
  { value: 'JACKET', label: 'Jackets' },
];

const URGENCY_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const EMPTY_FORM = {
  shelterId: '',
  itemType: 'BLANKET',
  quantity: '',
  peopleInNeed: '',
  urgency: 'MEDIUM',
};

function validate(form) {
  const errors = {};

  if (!form.shelterId.trim()) {
    errors.shelterId = 'Shelter ID is required.';
  }

  const quantity = Number(form.quantity);
  if (!form.quantity.trim()) {
    errors.quantity = 'Quantity is required.';
  } else if (!Number.isInteger(quantity) || quantity <= 0) {
    errors.quantity = 'Quantity must be a positive whole number.';
  }

  const peopleInNeed = Number(form.peopleInNeed);
  if (!form.peopleInNeed.trim()) {
    errors.peopleInNeed = 'People in need is required.';
  } else if (!Number.isInteger(peopleInNeed) || peopleInNeed <= 0) {
    errors.peopleInNeed = 'People in need must be a positive whole number.';
  }

  if (!ITEM_TYPES.some((option) => option.value === form.itemType)) {
    errors.itemType = 'Choose a resource type.';
  }

  if (!URGENCY_LEVELS.includes(form.urgency)) {
    errors.urgency = 'Choose an urgency level.';
  }

  return errors;
}

function RequestForm({ onSubmit, isSubmitting }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const succeeded = await onSubmit(buildCreateRequestPayload(form));
    if (succeeded) {
      setForm(EMPTY_FORM);
    }
  };

  return (
    <div className="wa-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">New Shelter Request</h2>
          <p className="wa-panel__subtitle">
            Submit a resource request to the WinterAid backend
          </p>
        </div>
      </header>

      <form className="wa-form" onSubmit={handleSubmit} noValidate>
        <label className="wa-form__field">
          <span className="wa-form__label">Shelter ID</span>
          <input
            className="wa-form__input wa-mono"
            type="text"
            value={form.shelterId}
            onChange={update('shelterId')}
            placeholder="SH107"
            autoComplete="off"
          />
          {errors.shelterId && (
            <span className="wa-form__error">{errors.shelterId}</span>
          )}
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Resource type</span>
          <select
            className="wa-form__input"
            value={form.itemType}
            onChange={update('itemType')}
          >
            {ITEM_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {errors.itemType && (
            <span className="wa-form__error">{errors.itemType}</span>
          )}
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Quantity</span>
          <input
            className="wa-form__input"
            type="number"
            min="1"
            step="1"
            value={form.quantity}
            onChange={update('quantity')}
            placeholder="20"
          />
          {errors.quantity && (
            <span className="wa-form__error">{errors.quantity}</span>
          )}
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">People in need</span>
          <input
            className="wa-form__input"
            type="number"
            min="1"
            step="1"
            value={form.peopleInNeed}
            onChange={update('peopleInNeed')}
            placeholder="30"
          />
          {errors.peopleInNeed && (
            <span className="wa-form__error">{errors.peopleInNeed}</span>
          )}
        </label>

        <label className="wa-form__field">
          <span className="wa-form__label">Urgency</span>
          <select
            className="wa-form__input"
            value={form.urgency}
            onChange={update('urgency')}
          >
            {URGENCY_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level.charAt(0) + level.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
          {errors.urgency && (
            <span className="wa-form__error">{errors.urgency}</span>
          )}
        </label>

        <div className="wa-form__actions">
          <button
            className="wa-btn"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Submitting…' : 'Create Request'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ShelterRequestsPage() {
  const {
    requests,
    isLoading,
    isFallback,
    listError,
    isSubmitting,
    submitMessage,
    submitError,
    submitRequest,
  } = useShelterRequests();

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Shelter Requests</h1>
          <p className="wa-hero__subtitle">
            Review live shelter resource requests submitted to WinterAid and
            create new requests that reserve blankets or jackets for shelters
            in need.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      <StatusStrip isLoading={isLoading} isFallback={isFallback} error={listError} />

      {submitMessage && (
        <p className="wa-status wa-status--live" role="status">
          {submitMessage}
        </p>
      )}
      {submitError && (
        <p className="wa-status wa-status--fallback" role="alert">
          Request was not created: {submitError}
        </p>
      )}

      <RequestsTable
        requests={requests}
        title="Shelter Requests"
        subtitle="All shelter resource requests returned by the WinterAid backend"
      />

      <div className="wa-form-panel">
        <RequestForm onSubmit={submitRequest} isSubmitting={isSubmitting} />
      </div>
    </>
  );
}
