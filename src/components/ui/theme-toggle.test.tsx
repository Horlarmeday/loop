import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  it('renders theme toggle and switches between dark and light', () => {
    document.documentElement.dataset.theme = 'dark';
    render(<ThemeToggle />);

    const button = screen.getByRole('button');
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(document.documentElement.dataset.theme).toBe('light');

    fireEvent.click(button);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
