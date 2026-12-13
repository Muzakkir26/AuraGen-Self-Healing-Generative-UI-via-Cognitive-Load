import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FilingSummary, type FilingSectionStatus } from '../portal/FilingSummary';

const SECTIONS: FilingSectionStatus[] = [
  { id: 'section-a', title: 'Entity Details', done: 4, total: 4 },
  { id: 'section-b', title: 'Revenue & Deductions', done: 1, total: 3 },
  { id: 'section-c', title: 'Declaration', done: 0, total: 2 },
];

const EMPTY_ESTIMATE = { revenue: '', deductions: '', addBack: '', rate: '', total: null };

describe('FilingSummary', () => {
  test('shows overall progress and marks the first unfinished section as current', () => {
    render(<FilingSummary sections={SECTIONS} completed={5} total={9} estimate={EMPTY_ESTIMATE} />);

    expect(screen.getByText('56%')).toBeInTheDocument();
    expect(screen.getByText('5/9 fields · 4 to go')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Form sections' });
    const current = within(nav).getByRole('button', { name: /Revenue & Deductions/ });
    expect(current).toHaveAttribute('aria-current', 'step');
    expect(within(nav).getByRole('button', { name: /Entity Details/ })).not.toHaveAttribute('aria-current');
    expect(within(current).getByText('1/3')).toBeInTheDocument();
  });

  test('asks for inputs until the liability can be computed, then shows the breakdown', () => {
    const { rerender } = render(
      <FilingSummary sections={SECTIONS} completed={0} total={9} estimate={EMPTY_ESTIMATE} />
    );
    expect(screen.getByText(/Add revenue, deductions and a tax rate/i)).toBeInTheDocument();

    rerender(
      <FilingSummary
        sections={SECTIONS}
        completed={9}
        total={9}
        estimate={{ revenue: '250,000', deductions: '62,500', addBack: '4,000', rate: '21.5', total: '41,172.50' }}
      />
    );
    expect(screen.getByText('$41,172.50')).toBeInTheDocument();
    expect(screen.getByText('−$62,500')).toBeInTheDocument();
    expect(screen.getByText('21.5%')).toBeInTheDocument();
    expect(screen.getByText('Everything is filled in')).toBeInTheDocument();
  });

  test('section buttons scroll to the section and focus its first field', () => {
    render(
      <section>
        <div id="section-b">Revenue heading</div>
        <input aria-label="revenue input" />
        <FilingSummary sections={SECTIONS} completed={5} total={9} estimate={EMPTY_ESTIMATE} />
      </section>
    );
    const target = document.getElementById('section-b') as HTMLElement;
    target.scrollIntoView = jest.fn();

    fireEvent.click(screen.getByRole('button', { name: /Revenue & Deductions/ }));
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(screen.getByLabelText('revenue input')).toHaveFocus();
  });
});
