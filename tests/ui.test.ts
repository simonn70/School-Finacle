import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createElement as h, act } from 'react';
import type { Root } from 'react-dom/client';
import { ActionForm } from '../src/components/action-form';
import { Field } from '../src/components/form-feedback';
import { StudentPicker } from '../src/components/student-picker';
import { paymentSchema } from '../src/lib/validation';
import { validationState } from '../src/lib/form-state';
import { withPeriod } from '../src/lib/period';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
for (const key of [
  'window',
  'self',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'HTMLDialogElement',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'FormData',
]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key as keyof typeof dom.window],
    configurable: true,
  });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// jsdom has no browser dialog or navigation implementation; test the app's event flow.
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
  this.querySelector<HTMLButtonElement>('button')?.focus();
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
dom.window.HTMLFormElement.prototype.requestSubmit = function () {
  if (this.checkValidity())
    this.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
};
const { createRoot } = await import('react-dom/client');
let root: Root | undefined;
let container: HTMLDivElement;
async function mount(element: Parameters<Root['render']>[0]) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(element));
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = undefined;
});
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      value,
    );
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function click(button: HTMLButtonElement) {
  await act(async () => button.click());
}

test('student search selects the correct ID by keyboard and clears stale selection on editing', async () => {
  const students = [
    {
      id: 'first',
      name: 'Ama Owusu',
      admissionNumber: 'ADM-001',
      className: 'Basic 1',
      balance: 40000,
      credit: 0,
    },
    {
      id: 'second',
      name: 'Ama Mensah',
      admissionNumber: 'ADM-002',
      className: 'Basic 2',
      balance: 0,
      credit: 10000,
    },
  ];
  await mount(
    h(
      'form',
      null,
      h(Field, {
        label: 'Student',
        children: h(StudentPicker, { name: 'studentId', students, currency: 'GHS' }),
      }),
    ),
  );
  const input = container.querySelector<HTMLInputElement>('[role="combobox"]')!;
  assert.ok(input.labels?.length);
  await type(input, 'ADM-002');
  assert.match(container.querySelector('[role="listbox"]')!.textContent!, /Ama Mensah/);
  assert.doesNotMatch(container.querySelector('[role="listbox"]')!.textContent!, /Ama Owusu/);
  await act(async () =>
    input.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    ),
  );
  assert.equal(container.querySelector<HTMLInputElement>('[name="studentId"]')!.value, 'second');
  assert.match(container.querySelector('.selected-student')!.textContent!, /credit/);
  await type(input, 'unknown');
  assert.equal(container.querySelector<HTMLInputElement>('[name="studentId"]')!.value, '');
  assert.equal(input.validity.customError, true);
  assert.match(container.textContent!, /No students match/);
  await act(async () => container.querySelector('form')!.reset());
  assert.equal(input.value, '');
  assert.equal(input.validity.customError, false);
});

test('server field errors identify the input, announce errors and focus the first invalid field', async () => {
  await mount(
    h(ActionForm, {
      action: async () => ({
        error: 'Please check the highlighted fields.',
        fieldErrors: { amount: ['Enter an amount greater than zero.'] },
      }),
      children: h(Field, {
        label: 'Amount',
        hint: 'In GHS',
        children: h('input', { name: 'amount', defaultValue: '0' }),
      }),
    }),
  );
  await click(container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  const input = container.querySelector<HTMLInputElement>('[name="amount"]')!;
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(document.activeElement, input);
  const descriptions = input
    .getAttribute('aria-describedby')!
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' ');
  assert.match(descriptions, /In GHS/);
  assert.match(descriptions, /greater than zero/);
  assert.match(container.querySelector('[role="alert"]')!.textContent!, /highlighted fields/);
});

test('payment reversal requires review and confirmation; cancel never submits', async () => {
  const submitted: FormData[] = [];
  await mount(
    h(ActionForm, {
      variant: 'danger',
      submitLabel: 'Review payment reversal',
      confirmation: {
        title: 'Confirm payment reversal',
        description: 'Recalculate balances without a refund.',
        details: [
          { label: 'Receipt', value: 'RCT-000001' },
          { label: 'Student', value: 'Ama Owusu' },
          { label: 'Amount', value: 'GHS 600.00' },
        ],
        confirmLabel: 'Confirm reversal',
      },
      action: async (_state, data) => {
        submitted.push(data);
        return { success: 'Payment reversed.' };
      },
      children: h(Field, {
        label: 'Reason',
        children: h('input', { name: 'reason', defaultValue: 'Incorrect entry', required: true }),
      }),
    }),
  );
  const review = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  await click(review);
  const dialog = container.querySelector('dialog')!;
  assert.equal(dialog.open, true);
  assert.equal(submitted.length, 0);
  assert.match(dialog.textContent!, /RCT-000001/);
  assert.match(dialog.textContent!, /Ama Owusu/);
  assert.match(dialog.textContent!, /Incorrect entry/);
  await click(dialog.querySelector<HTMLButtonElement>('button')!);
  assert.equal(dialog.open, false);
  assert.equal(submitted.length, 0);
  await click(review);
  await click(dialog.querySelector<HTMLButtonElement>('.danger')!);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].get('confirmAction'), 'confirmed');
  assert.equal(submitted[0].get('reason'), 'Incorrect entry');
});

test('validation reports every affected field, including a missing bank reference', () => {
  const result = paymentSchema.safeParse({
    studentId: 'bad',
    periodId: 'bad',
    amount: '0',
    method: 'BANK',
    reference: '',
    paidOn: '2026-01-10',
    idempotencyKey: '8a55b2a5-1253-4a9b-926b-a6cb589ab048',
  });
  assert.equal(result.success, false);
  if (!result.success) {
    const state = validationState(result.error);
    assert.ok(state.fieldErrors?.studentId);
    assert.ok(state.fieldErrors?.periodId);
    assert.ok(state.fieldErrors?.amount);
    assert.ok(state.fieldErrors?.reference);
  }
});

test('period-aware links preserve context, existing queries, anchors and explicit overrides', () => {
  assert.equal(
    withPeriod('/students?view=payments#receipt', 'term-a'),
    '/students?view=payments&period=term-a#receipt',
  );
  assert.equal(withPeriod('/reports?period=term-b', 'term-a'), '/reports?period=term-b');
  assert.equal(withPeriod('https://example.test', 'term-a'), 'https://example.test');
  assert.equal(withPeriod('//example.test', 'term-a'), '//example.test');
});

test('payment validation keeps the selected student and entered amount for correction', async () => {
  await mount(
    h(ActionForm, {
      action: async () => ({
        error: 'Please check the highlighted fields.',
        fieldErrors: { amount: ['Enter a valid amount.'] },
      }),
      children: [
        h(Field, {
          key: 'student',
          label: 'Student',
          children: h(StudentPicker, {
            name: 'studentId',
            currency: 'GHS',
            students: [
              {
                id: 'ama',
                name: 'Ama Owusu',
                admissionNumber: 'ADM-001',
                className: 'Basic 1',
                balance: 10000,
                credit: 0,
              },
            ],
          }),
        }),
        h(Field, {
          key: 'amount',
          label: 'Amount',
          children: h('input', { name: 'amount', defaultValue: '' }),
        }),
      ],
    }),
  );
  const input = container.querySelector<HTMLInputElement>('[role="combobox"]')!;
  await type(input, 'Ama');
  await act(async () =>
    input.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    ),
  );
  await type(container.querySelector<HTMLInputElement>('[name="amount"]')!, 'bad amount');
  await click(container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  assert.equal(container.querySelector<HTMLInputElement>('[name="studentId"]')!.value, 'ama');
  assert.equal(container.querySelector<HTMLInputElement>('[name="amount"]')!.value, 'bad amount');
  assert.match(input.value, /Ama Owusu/);
});

test('forms that clear after success still preserve edits after a validation error', async () => {
  await mount(
    h(ActionForm, {
      resetOnSuccess: true,
      action: async () => ({
        error: 'Please check the highlighted fields.',
        fieldErrors: { name: ['Use a different name.'] },
      }),
      children: h(Field, {
        label: 'Name',
        children: h('input', { name: 'name', defaultValue: '' }),
      }),
    }),
  );
  const input = container.querySelector<HTMLInputElement>('[name="name"]')!;
  await type(input, 'Entered name');
  await click(container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  assert.equal(input.value, 'Entered name');
});

test('successful saves focus the result and expose a useful next step', async () => {
  await mount(
    h(ActionForm, {
      action: async () => ({
        success: 'Class saved.',
        nextActions: [{ label: 'Add students', href: '/students/new?class=class-one' }],
      }),
      cancelHref: '/academics?tab=classes',
      children: h(Field, {
        label: 'Class name',
        children: h('input', { name: 'name', defaultValue: 'Basic 3' }),
      }),
    }),
  );
  assert.equal(
    container.querySelector<HTMLAnchorElement>('.form-actions a')?.getAttribute('href'),
    '/academics?tab=classes',
  );
  await click(container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  const result = container.querySelector<HTMLElement>('[role="status"]')!;
  assert.equal(document.activeElement, result);
  assert.equal(result.querySelector('a')?.getAttribute('href'), '/students/new?class=class-one');
});

import { EnrollmentSelection } from '../src/modules/students/enrollment-selection';
test('class enrollment selection skips enrolled students and keeps selected IDs while searching', async () => {
  let submitted: string[] = [];
  await mount(
    h(EnrollmentSelection, {
      candidates: [
        { id: 'ama', name: 'Ama Owusu', admission: 'ADM-01', balance: 10000, enrolledClass: '' },
        { id: 'kojo', name: 'Kojo Mensah', admission: 'ADM-02', balance: 0, enrolledClass: '' },
        {
          id: 'esi',
          name: 'Esi Doe',
          admission: 'ADM-03',
          balance: 5000,
          enrolledClass: 'Basic 2',
        },
      ],
      sourcePeriodId: 'old',
      sourceClassId: 'basic1',
      periodId: 'new',
      classId: 'basic2',
      currency: 'GHS',
      action: async (_, form) => {
        submitted = form.getAll('studentIds').map(String);
        return { success: 'Enrollment saved.' };
      },
    }),
  );
  const boxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  assert.equal(boxes[2].disabled, true);
  await act(async () => boxes[0].click());
  await type(container.querySelector<HTMLInputElement>('input[type="search"]')!, 'Kojo');
  assert.equal(container.querySelectorAll('tbody tr').length, 1);
  assert.equal(container.querySelector<HTMLInputElement>('[name="studentIds"]')?.value, 'ama');
  await click(container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  assert.deepEqual(submitted, ['ama']);
  assert.match(container.querySelector('[role="status"]')!.textContent!, /Enrollment saved/);
});
