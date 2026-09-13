import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Field, Textarea } from './field';

describe('Field', () => {
  it('pairs the label to its control, so the control is findable by its label', () => {
    render(
      <Field label="Your answer">
        {({ id }) => <Textarea id={id} name="answer" />}
      </Field>,
    );

    // getByLabelText only resolves through a real for/id pairing — the exact
    // check issue #2's D5 carried forward, and the one `forgroep=` failed.
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
  });

  it('generates distinct ids so two fields on one screen never collide', () => {
    render(
      <>
        <Field label="Your answer">
          {({ id }) => <Textarea id={id} name="answer" />}
        </Field>
        <Field label="Your notes">
          {({ id }) => <Textarea id={id} name="notes" />}
        </Field>
      </>,
    );

    const answer = screen.getByLabelText('Your answer');
    const notes = screen.getByLabelText('Your notes');
    expect(answer.id).not.toBe(notes.id);
    expect(answer).not.toBe(notes);
  });

  it('focuses the control when its label is clicked', async () => {
    render(
      <Field label="Your answer">
        {({ id }) => <Textarea id={id} name="answer" />}
      </Field>,
    );

    await userEvent.click(screen.getByText('Your answer'));
    expect(screen.getByLabelText('Your answer')).toHaveFocus();
  });

  it('accepts typing and reports its value', async () => {
    render(
      <Field label="Your answer">
        {({ id }) => <Textarea id={id} name="answer" />}
      </Field>,
    );

    const control = screen.getByLabelText('Your answer');
    await userEvent.type(control, 'Write-through with a short TTL.');
    expect(control).toHaveValue('Write-through with a short TTL.');
  });
});
