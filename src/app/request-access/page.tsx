'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, MapPin, Store } from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { INDIAN_STATES } from '@/lib/shared-constants';

type Step1Field = 'ownerName' | 'shopName' | 'email' | 'phone' | 'password';
type Step2Field = 'address' | 'area' | 'city' | 'state' | 'pincode';
type FieldName = Step1Field | Step2Field;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIA_PHONE_RE = /^[6-9]\d{9}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;

export default function RequestAccessPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState({
    ownerName: '',
    shopName: '',
    email: '',
    phone: '',
    password: '',
    address: '',
    area: '',
    city: '',
    state: '',
    pincode: '',
    estDailyOrders: '',
    website: '', // honeypot
  });

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState<{
    message: string;
    adminPhone: string;
    adminEmail: string;
  } | null>(null);

  const step2HeadingRef = useRef<HTMLHeadingElement>(null);

  const refs: Record<FieldName, React.RefObject<HTMLInputElement & HTMLSelectElement>> = {
    ownerName: useRef(null),
    shopName: useRef(null),
    email: useRef(null),
    phone: useRef(null),
    password: useRef(null),
    address: useRef(null),
    area: useRef(null),
    city: useRef(null),
    state: useRef(null),
    pincode: useRef(null),
  };

  function validateField(name: FieldName, value: string): string {
    const trimmed = value.trim();
    switch (name) {
      case 'ownerName':
        return trimmed.length < 2 ? 'Enter the owner’s full name (at least 2 characters).' : '';
      case 'shopName':
        return trimmed.length < 2 ? 'Enter your shop name (at least 2 characters).' : '';
      case 'email':
        return EMAIL_RE.test(trimmed)
          ? ''
          : 'Enter a valid email address (e.g. you@gmail.com).';
      case 'phone':
        return INDIA_PHONE_RE.test(trimmed)
          ? ''
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
      case 'password':
        return value.length >= 6
          ? ''
          : 'Password must be at least 6 characters (any combination allowed).';
      case 'address':
        return trimmed.length < 3 ? 'Enter your shop / building / street address.' : '';
      case 'area':
        return trimmed.length < 2 ? 'Enter your area or locality.' : '';
      case 'city':
        return trimmed.length < 2 ? 'Enter your city name.' : '';
      case 'state':
        return trimmed.length < 2 ? 'Please select your state.' : '';
      case 'pincode':
        return PINCODE_RE.test(trimmed) ? '' : 'Enter a valid 6-digit Indian pincode.';
    }
  }

  function handleFieldChange(name: FieldName, nextValue: string) {
    setForm((prev) => ({ ...prev, [name]: nextValue }));
    setServerError('');
    if (fieldErrors[name]) {
      const err = validateField(name, nextValue);
      if (!err) {
        setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
      }
    }
  }

  function handleFieldBlur(name: FieldName) {
    setTouched((prev) => ({ ...prev, [name]: true }));
    const err = validateField(name, form[name]);
    setFieldErrors((prev) => ({ ...prev, [name]: err || undefined }));
  }

  function validateStepFields(fields: FieldName[]): FieldName | null {
    const nextErrors: Partial<Record<FieldName, string>> = { ...fieldErrors };
    const nextTouched: Partial<Record<FieldName, boolean>> = { ...touched };
    let firstInvalid: FieldName | null = null;

    for (const key of fields) {
      nextTouched[key] = true;
      const err = validateField(key, form[key]);
      if (err) {
        nextErrors[key] = err;
        if (!firstInvalid) firstInvalid = key;
      } else {
        delete nextErrors[key];
      }
    }

    setFieldErrors(nextErrors);
    setTouched(nextTouched);
    return firstInvalid;
  }

  function handleNextStep(e: React.FormEvent) {
    e.preventDefault();
    setServerError('');
    const firstInvalid = validateStepFields([
      'ownerName',
      'shopName',
      'email',
      'phone',
      'password',
    ]);
    if (firstInvalid) {
      refs[firstInvalid].current?.focus();
      return;
    }
    setStep(2);
    setTimeout(() => {
      step2HeadingRef.current?.focus();
    }, 20);
  }

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError('');

    const firstInvalid = validateStepFields(['address', 'area', 'city', 'state', 'pincode']);
    if (firstInvalid) {
      refs[firstInvalid].current?.focus();
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/request-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        const f = data.field as FieldName | undefined;
        if (f && f in refs) {
          setFieldErrors((prev) => ({ ...prev, [f]: data.error }));
          setTouched((prev) => ({ ...prev, [f]: true }));
          if (['ownerName', 'shopName', 'email', 'phone', 'password'].includes(f)) {
            setStep(1);
            setTimeout(() => refs[f].current?.focus(), 20);
          } else {
            refs[f].current?.focus();
          }
        } else {
          setServerError(data.error || 'Could not submit request.');
        }
        return;
      }
      setDone({
        message: data.message,
        adminPhone: data.adminPhone,
        adminEmail: data.adminEmail,
      });
    } catch {
      setServerError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen surface-light bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-block">
            <PrintdockLogo size={40} />
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Request Shopkeeper Access</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your account stays pending until Admin approves &amp; assigns your QR link
          </p>
        </div>

        {/* Step Indicator */}
        {!done && (
          <nav aria-label="Registration steps" className="mb-5">
            <ol className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <li
                aria-current={step === 1 ? 'step' : undefined}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 border ${
                  step === 1
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                <Store className="h-3.5 w-3.5" />
                <span>1. Basic Details</span>
              </li>
              <li
                aria-current={step === 2 ? 'step' : undefined}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 border ${
                  step === 2
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-400'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>2. Shop Address</span>
              </li>
            </ol>
          </nav>
        )}

        <div className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-slate-200 sm:p-8">
          {done ? (
            <div className="text-center py-4 space-y-4">
              <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
              <h2 className="text-xl font-bold text-slate-900">Request Submitted!</h2>
              <p className="text-sm text-slate-600">{done.message}</p>
              <div className="rounded-xl bg-blue-50 p-4 text-left text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-blue-900">Need faster approval? Contact Admin:</p>
                <p>Phone / WhatsApp: {done.adminPhone}</p>
                <p>Email: {done.adminEmail}</p>
              </div>
              <Link
                href="/login"
                className="inline-block rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Go to Login
              </Link>
            </div>
          ) : step === 1 ? (
            /* STEP 1: SIMPLE OWNER + SHOP + EMAIL + PHONE + PASSWORD */
            <form onSubmit={handleNextStep} noValidate className="space-y-4">
              <h2 className="text-base font-bold text-slate-900">Step 1: Basic Shop Details</h2>

              {serverError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 p-3.5 text-sm text-red-700 ring-1 ring-red-200"
                >
                  {serverError}
                </div>
              )}

              {/* Honeypot */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                aria-hidden="true"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="hidden"
              />

              <div>
                <label htmlFor="ownerName" className="block text-sm font-medium text-slate-700 mb-1">
                  Owner Name <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={refs.ownerName}
                  id="ownerName"
                  name="ownerName"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  aria-invalid={Boolean(fieldErrors.ownerName)}
                  aria-describedby={fieldErrors.ownerName ? 'ownerName-error' : undefined}
                  value={form.ownerName}
                  onChange={(e) => handleFieldChange('ownerName', e.target.value)}
                  onBlur={() => handleFieldBlur('ownerName')}
                  placeholder="Ramesh Kumar"
                  className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                    fieldErrors.ownerName && touched.ownerName
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300 bg-white focus:border-blue-600'
                  }`}
                />
                {fieldErrors.ownerName && touched.ownerName && (
                  <p id="ownerName-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.ownerName}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="shopName" className="block text-sm font-medium text-slate-700 mb-1">
                  Shop Name <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={refs.shopName}
                  id="shopName"
                  name="shopName"
                  required
                  enterKeyHint="next"
                  aria-invalid={Boolean(fieldErrors.shopName)}
                  aria-describedby={fieldErrors.shopName ? 'shopName-error' : undefined}
                  value={form.shopName}
                  onChange={(e) => handleFieldChange('shopName', e.target.value)}
                  onBlur={() => handleFieldBlur('shopName')}
                  placeholder="Sharma Xerox & Prints"
                  className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                    fieldErrors.shopName && touched.shopName
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300 bg-white focus:border-blue-600'
                  }`}
                />
                {fieldErrors.shopName && touched.shopName && (
                  <p id="shopName-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.shopName}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email Address <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={refs.email}
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  value={form.email}
                  onChange={(e) => handleFieldChange('email', e.target.value)}
                  onBlur={() => handleFieldBlur('email')}
                  placeholder="shop@gmail.com"
                  className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                    fieldErrors.email && touched.email
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300 bg-white focus:border-blue-600'
                  }`}
                />
                {fieldErrors.email && touched.email && (
                  <p id="email-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                  Phone Number <span aria-hidden="true">*</span>
                </label>
                <div
                  className={`flex items-center min-h-[48px] rounded-xl border overflow-hidden focus-within:border-blue-600 ${
                    fieldErrors.phone && touched.phone
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  <span className="select-none bg-slate-100 px-3.5 py-3 text-sm font-semibold text-slate-700 border-r border-slate-200">
                    +91
                  </span>
                  <input
                    ref={refs.phone}
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[6-9][0-9]{9}"
                    autoComplete="tel-national"
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.phone)}
                    aria-describedby={fieldErrors.phone ? 'phone-error' : 'phone-hint'}
                    value={form.phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      handleFieldChange('phone', digits);
                    }}
                    onBlur={() => handleFieldBlur('phone')}
                    placeholder="9876543210"
                    className="w-full min-h-[48px] bg-transparent px-3.5 text-base text-slate-900 focus:outline-none"
                  />
                </div>
                {fieldErrors.phone && touched.phone ? (
                  <p id="phone-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.phone}
                  </p>
                ) : (
                  <p id="phone-hint" className="mt-1 text-[11px] text-slate-500">
                    10-digit Indian mobile number
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
                  Create Password <span aria-hidden="true">*</span>
                </label>
                <p id="password-hint" className="text-xs text-slate-500 mb-1">
                  Minimum 6 characters — any combination you prefer
                </p>
                <div className="relative">
                  <input
                    ref={refs.password}
                    id="password"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? 'password-hint password-error' : 'password-hint'
                    }
                    value={form.password}
                    onChange={(e) => handleFieldChange('password', e.target.value)}
                    onBlur={() => handleFieldBlur('password')}
                    placeholder="At least 6 characters"
                    className={`w-full min-h-[48px] rounded-xl border px-3.5 pr-11 text-base text-slate-900 focus:outline-none ${
                      fieldErrors.password && touched.password
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300 bg-white focus:border-blue-600'
                    }`}
                  />
                  <button
                    type="button"
                    aria-pressed={showPass}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && touched.password && (
                  <p id="password-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                enterKeyHint="next"
                className="w-full min-h-[48px] rounded-xl bg-blue-600 py-3 text-base font-semibold text-white hover:bg-blue-700 transition inline-flex items-center justify-center gap-2"
              >
                <span>Continue to Address</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="text-center text-sm text-slate-600 pt-2">
                Already approved?{' '}
                <Link href="/login" className="font-semibold text-blue-600">
                  Log in
                </Link>
              </p>
            </form>
          ) : (
            /* STEP 2: SHOP ADDRESS (AREA, CITY, STATE, PINCODE) + OPTIONAL INFO */
            <form onSubmit={handleFinalSubmit} noValidate className="space-y-4">
              <div className="flex items-center justify-between">
                <h2
                  ref={step2HeadingRef}
                  tabIndex={-1}
                  className="text-base font-bold text-slate-900 focus:outline-none"
                >
                  Step 2: Shop Address &amp; Details
                </h2>
                <span className="text-xs font-medium text-slate-500">{form.shopName}</span>
              </div>

              {serverError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 p-3.5 text-sm text-red-700 ring-1 ring-red-200"
                >
                  {serverError}
                </div>
              )}

              <div>
                <label htmlFor="address" className="block text-sm font-medium text-slate-700 mb-1">
                  Shop / Street Address <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={refs.address}
                  id="address"
                  name="address"
                  required
                  autoComplete="street-address"
                  enterKeyHint="next"
                  aria-invalid={Boolean(fieldErrors.address)}
                  aria-describedby={fieldErrors.address ? 'address-error' : undefined}
                  value={form.address}
                  onChange={(e) => handleFieldChange('address', e.target.value)}
                  onBlur={() => handleFieldBlur('address')}
                  placeholder="Shop No. 12, Main Market Road"
                  className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                    fieldErrors.address && touched.address
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300 bg-white focus:border-blue-600'
                  }`}
                />
                {fieldErrors.address && touched.address && (
                  <p id="address-error" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.address}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="area" className="block text-sm font-medium text-slate-700 mb-1">
                    Area / Locality <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={refs.area}
                    id="area"
                    name="area"
                    required
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.area)}
                    aria-describedby={fieldErrors.area ? 'area-error' : undefined}
                    value={form.area}
                    onChange={(e) => handleFieldChange('area', e.target.value)}
                    onBlur={() => handleFieldBlur('area')}
                    placeholder="Laxmi Nagar"
                    className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                      fieldErrors.area && touched.area
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300 bg-white focus:border-blue-600'
                    }`}
                  />
                  {fieldErrors.area && touched.area && (
                    <p id="area-error" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.area}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="city" className="block text-sm font-medium text-slate-700 mb-1">
                    City <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={refs.city}
                    id="city"
                    name="city"
                    required
                    autoComplete="address-level2"
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.city)}
                    aria-describedby={fieldErrors.city ? 'city-error' : undefined}
                    value={form.city}
                    onChange={(e) => handleFieldChange('city', e.target.value)}
                    onBlur={() => handleFieldBlur('city')}
                    placeholder="New Delhi"
                    className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                      fieldErrors.city && touched.city
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300 bg-white focus:border-blue-600'
                    }`}
                  />
                  {fieldErrors.city && touched.city && (
                    <p id="city-error" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.city}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="state" className="block text-sm font-medium text-slate-700 mb-1">
                    State <span aria-hidden="true">*</span>
                  </label>
                  <select
                    ref={refs.state}
                    id="state"
                    name="state"
                    required
                    autoComplete="address-level1"
                    aria-invalid={Boolean(fieldErrors.state)}
                    aria-describedby={fieldErrors.state ? 'state-error' : undefined}
                    value={form.state}
                    onChange={(e) => handleFieldChange('state', e.target.value)}
                    onBlur={() => handleFieldBlur('state')}
                    className={`w-full min-h-[48px] rounded-xl border bg-white px-3.5 text-base text-slate-900 focus:outline-none ${
                      fieldErrors.state && touched.state
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300 bg-white focus:border-blue-600'
                    }`}
                  >
                    <option value="">Select State</option>
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.state && touched.state && (
                    <p id="state-error" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.state}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="pincode" className="block text-sm font-medium text-slate-700 mb-1">
                    Pincode <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={refs.pincode}
                    id="pincode"
                    name="pincode"
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[1-9][0-9]{5}"
                    autoComplete="postal-code"
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.pincode)}
                    aria-describedby={fieldErrors.pincode ? 'pincode-error' : undefined}
                    value={form.pincode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      handleFieldChange('pincode', digits);
                    }}
                    onBlur={() => handleFieldBlur('pincode')}
                    placeholder="110092"
                    className={`w-full min-h-[48px] rounded-xl border px-3.5 text-base text-slate-900 focus:outline-none ${
                      fieldErrors.pincode && touched.pincode
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300 bg-white focus:border-blue-600'
                    }`}
                  />
                  {fieldErrors.pincode && touched.pincode && (
                    <p id="pincode-error" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.pincode}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="estDailyOrders"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Estimated Daily Orders &amp; Printers{' '}
                  <span className="text-xs font-normal text-slate-400">(Optional)</span>
                </label>
                <select
                  id="estDailyOrders"
                  name="estDailyOrders"
                  value={form.estDailyOrders}
                  onChange={(e) => setForm({ ...form, estDailyOrders: e.target.value })}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select (Optional)</option>
                  <option value="Under 20 orders / 1 printer">Under 20 orders / 1 printer</option>
                  <option value="20-50 orders / 1-2 printers">20-50 orders / 1-2 printers</option>
                  <option value="50-150 orders / 2-3 printers">50-150 orders / 2-3 printers</option>
                  <option value="150+ orders / 3+ printers">150+ orders / 3+ printers</option>
                </select>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  enterKeyHint="previous"
                  onClick={() => setStep(1)}
                  className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  enterKeyHint="done"
                  className="flex-1 min-h-[48px] rounded-xl bg-blue-600 py-3 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
                >
                  {loading ? 'Submitting...' : 'Submit Access Request'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
