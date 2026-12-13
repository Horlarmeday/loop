import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CalibrationCaveat } from './calibration-caveat';

describe('CalibrationCaveat', () => {
  it('renders prominent uncalibrated caveat when 0 real outcomes are recorded', () => {
    render(
      <CalibrationCaveat
        calibration={{
          status: 'uncalibrated',
          sampleSize: 0,
          label: 'Uncalibrated · based on 0 real outcomes',
          accuracyPercent: null,
        }}
      />,
    );

    const note = screen.getByRole('note', { name: 'Calibration status' });
    expect(note).toBeInTheDocument();
    expect(
      screen.getByText('UNCALIBRATED · BASED ON 0 REAL OUTCOMES'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /biased toward Not Ready until real outcomes accumulate/i,
      ),
    ).toBeInTheDocument();
  });

  it('renders progress toward calibration when partial outcomes exist', () => {
    render(
      <CalibrationCaveat
        calibration={{
          status: 'uncalibrated',
          sampleSize: 2,
          label: 'Uncalibrated · based on 2 real outcomes',
          accuracyPercent: 50,
        }}
      />,
    );

    expect(
      screen.getByText('UNCALIBRATED · BASED ON 2 REAL OUTCOMES'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 of 5 real interview outcomes recorded/i),
    ).toBeInTheDocument();
  });

  it('renders calibrated status with hit rate when 5+ real outcomes exist', () => {
    render(
      <CalibrationCaveat
        calibration={{
          status: 'calibrated',
          sampleSize: 6,
          label: 'Calibrated · based on 6 real outcomes',
          accuracyPercent: 83,
        }}
      />,
    );

    expect(
      screen.getByText('CALIBRATED · BASED ON 6 REAL OUTCOMES · 83% HIT RATE'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Verdict accuracy is tracked against recorded real/i),
    ).toBeInTheDocument();
  });
});
