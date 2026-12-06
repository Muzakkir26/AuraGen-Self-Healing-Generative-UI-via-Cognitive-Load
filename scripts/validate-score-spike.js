#!/usr/bin/env node
'use strict';

/**
 * Week 3 Score-Spike Validation Script
 *
 * Simulates a multi-phase user session at 0.8s telemetry intervals:
 *   1. Calm typing / baseline (0.0s - 4.0s): score remains below 70, triggerAI = false.
 *   2. Confusion & friction spike (4.8s - 9.6s): erratic mouse velocity, field pause,
 *      and rage clicks push score >= 70, triggering AI intervention.
 *   3. Post-intervention recovery (10.4s - 16.0s): cursor stops, typing resets pauseTime,
 *      and rage clicks decay back to 0 baseline.
 *
 * Generates recorded timeline evidence in docs/evidence/:
 *   - docs/evidence/score-spike-timeline.json
 *   - docs/evidence/score-spike-chart.svg
 *   - docs/evidence/score-spike-report.md
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { calculateScore } = require('../server/telemetryService');

const THRESHOLD = 70;
const EVIDENCE_DIR = path.join(__dirname, '..', 'docs', 'evidence');

const SESSION_SAMPLES = [
  // Phase 1: Calm baseline & normal form interaction
  { tSec: 0.0, phase: 'calm', fieldName: 'tax_id', mouseSpeed: 0, pauseTime: 0, rageClicks: 0, note: 'Zero-activity baseline' },
  { tSec: 0.8, phase: 'calm', fieldName: 'tax_id', mouseSpeed: 35, pauseTime: 0, rageClicks: 0, note: 'Normal cursor move & typing' },
  { tSec: 1.6, phase: 'calm', fieldName: 'tax_id', mouseSpeed: 42, pauseTime: 1, rageClicks: 0, note: 'Brief 1s glance' },
  { tSec: 2.4, phase: 'calm', fieldName: 'fiscal_period', mouseSpeed: 28, pauseTime: 0, rageClicks: 0, note: 'Steady input' },
  { tSec: 3.2, phase: 'calm', fieldName: 'naics_code', mouseSpeed: 48, pauseTime: 1, rageClicks: 0, note: 'Calm navigation' },
  { tSec: 4.0, phase: 'calm', fieldName: 'annual_income', mouseSpeed: 18, pauseTime: 0, rageClicks: 0, note: 'Focused annual_income' },

  // Phase 2a: Escalating friction (ramping up toward threshold)
  { tSec: 4.8, phase: 'escalating', fieldName: 'annual_income', mouseSpeed: 140, pauseTime: 2, rageClicks: 2, note: 'Erratic search + early clicks' },
  { tSec: 5.6, phase: 'escalating', fieldName: 'annual_income', mouseSpeed: 210, pauseTime: 3, rageClicks: 3, note: 'Escalating hesitation + rage clicks' },

  // Phase 2b: Confused / high cognitive load segment (>= 70)
  { tSec: 6.4, phase: 'confused', fieldName: 'annual_income', mouseSpeed: 120, pauseTime: 5, rageClicks: 4, note: 'Contract spec spike (score = 85)' },
  { tSec: 7.2, phase: 'confused', fieldName: 'annual_income', mouseSpeed: 360, pauseTime: 5, rageClicks: 4, note: 'Peak velocity + sustained friction (score = 90)' },
  { tSec: 8.0, phase: 'confused', fieldName: 'annual_income', mouseSpeed: 280, pauseTime: 6, rageClicks: 4, note: 'Sustained friction above threshold' },
  { tSec: 8.8, phase: 'confused', fieldName: 'annual_income', mouseSpeed: 110, pauseTime: 5, rageClicks: 3, note: 'Trigger active while user still stuck' },

  // Phase 3: Recovery & decay after wizard intervention
  { tSec: 9.6, phase: 'recovery', fieldName: 'annual_income', mouseSpeed: 25, pauseTime: 0, rageClicks: 3, note: 'User resumes typing; pauseTime resets' },
  { tSec: 10.4, phase: 'recovery', fieldName: 'annual_income', mouseSpeed: 0, pauseTime: 0, rageClicks: 3, note: 'Cursor stopped (>250ms); speed = 0' },
  { tSec: 12.0, phase: 'recovery', fieldName: 'annual_income', mouseSpeed: 0, pauseTime: 0, rageClicks: 2, note: 'Rage clicks decay (-1 after 2s)' },
  { tSec: 14.0, phase: 'recovery', fieldName: 'annual_income', mouseSpeed: 0, pauseTime: 0, rageClicks: 1, note: 'Rage clicks decay (-1 after 2s)' },
  { tSec: 16.0, phase: 'recovery', fieldName: 'annual_income', mouseSpeed: 0, pauseTime: 0, rageClicks: 0, note: 'Full decay back to 0 baseline' },
];

function evaluateSession() {
  return SESSION_SAMPLES.map((sample) => {
    const score = calculateScore(sample.mouseSpeed, sample.pauseTime, sample.rageClicks);
    const triggerAI = score >= THRESHOLD;
    return {
      ...sample,
      score,
      triggerAI,
    };
  });
}

function buildSvgChart(timeline) {
  const width = 920;
  const height = 420;
  const padLeft = 70;
  const padRight = 30;
  const padTop = 55;
  const padBottom = 65;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const maxT = timeline[timeline.length - 1].tSec;

  const xFor = (t) => padLeft + (t / maxT) * plotW;
  const yFor = (score) => padTop + ((100 - score) / 100) * plotH;

  const confusedPoints = timeline.filter((p) => p.phase === 'confused');
  const confusedStart = xFor(confusedPoints[0].tSec);
  const confusedEnd = xFor(confusedPoints[confusedPoints.length - 1].tSec);
  const thresholdY = yFor(THRESHOLD);

  const polylinePoints = timeline.map((p) => `${xFor(p.tSec).toFixed(1)},${yFor(p.score).toFixed(1)}`).join(' ');

  const areaPoints = [
    `${xFor(timeline[0].tSec).toFixed(1)},${yFor(0).toFixed(1)}`,
    ...timeline.map((p) => `${xFor(p.tSec).toFixed(1)},${yFor(p.score).toFixed(1)}`),
    `${xFor(timeline[timeline.length - 1].tSec).toFixed(1)},${yFor(0).toFixed(1)}`,
  ].join(' ');

  const yTicks = [0, 20, 40, 60, 70, 80, 100]
    .map((val) => {
      const y = yFor(val);
      const isThresh = val === THRESHOLD;
      return `
    <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="${isThresh ? '#ef4444' : '#e2e8f0'}" stroke-width="${isThresh ? 1.8 : 1}" ${isThresh ? 'stroke-dasharray="6 4"' : ''} />
    <text x="${padLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" font-family="Inter, Segoe UI, sans-serif" fill="${isThresh ? '#dc2626' : '#64748b'}" font-weight="${isThresh ? '700' : '500'}">${val}</text>`;
    })
    .join('');

  const xTicks = [0, 2, 4, 6, 8, 10, 12, 14, 16]
    .map((sec) => {
      const x = xFor(sec);
      return `
    <line x1="${x.toFixed(1)}" y1="${padTop}" x2="${x.toFixed(1)}" y2="${height - padBottom}" stroke="#f1f5f9" stroke-width="1" />
    <text x="${x.toFixed(1)}" y="${height - padBottom + 20}" text-anchor="middle" font-size="11" font-family="Inter, Segoe UI, sans-serif" fill="#64748b">${sec}s</text>`;
    })
    .join('');

  const dots = timeline
    .map((p) => {
      const cx = xFor(p.tSec).toFixed(1);
      const cy = yFor(p.score).toFixed(1);
      const fill = p.triggerAI ? '#dc2626' : '#4f46e5';
      return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${fill}" stroke="#ffffff" stroke-width="1.5" />`;
    })
    .join('\n    ');

  const peak = timeline.reduce((best, cur) => (cur.score > best.score ? cur : best), timeline[0]);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" rx="12" fill="#ffffff" />
  <text x="${padLeft}" y="28" font-size="16" font-weight="700" font-family="Inter, Segoe UI, sans-serif" fill="#0f172a">AuraGen Week 3 Score-Spike Validation Timeline</text>
  <text x="${padLeft}" y="45" font-size="11" font-family="Inter, Segoe UI, sans-serif" fill="#475569">Simulated session (0.8s streaming): score crosses threshold (70) only during the confused segment and decays back to 0</text>

  <!-- Confused segment highlight -->
  <rect x="${confusedStart.toFixed(1)}" y="${padTop}" width="${(confusedEnd - confusedStart).toFixed(1)}" height="${plotH}" fill="#fef2f2" />
  <text x="${((confusedStart + confusedEnd) / 2).toFixed(1)}" y="${padTop + 16}" text-anchor="middle" font-size="11" font-weight="700" font-family="Inter, Segoe UI, sans-serif" fill="#b91c1c">Confused Segment (AI Triggered)</text>

  <!-- Grid -->
  ${yTicks}
  ${xTicks}

  <!-- Threshold label -->
  <text x="${width - padRight - 6}" y="${(thresholdY - 6).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" font-family="Inter, Segoe UI, sans-serif" fill="#dc2626">Trigger Threshold (70)</text>

  <!-- Axes -->
  <line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${height - padBottom}" stroke="#94a3b8" stroke-width="1.5" />
  <line x1="${padLeft}" y1="${height - padBottom}" x2="${width - padRight}" y2="${height - padBottom}" stroke="#94a3b8" stroke-width="1.5" />

  <!-- Score curve -->
  <polygon points="${areaPoints}" fill="rgba(79, 70, 229, 0.10)" />
  <polyline points="${polylinePoints}" fill="none" stroke="#4f46e5" stroke-width="2.75" stroke-linejoin="round" stroke-linecap="round" />

  <!-- Sample points -->
  ${dots}

  <!-- Peak annotation -->
  <text x="${xFor(peak.tSec).toFixed(1)}" y="${(yFor(peak.score) - 12).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" font-family="Inter, Segoe UI, sans-serif" fill="#991b1b">Peak: ${peak.score}/100</text>

  <!-- Axis labels -->
  <text x="${(padLeft + plotW / 2).toFixed(1)}" y="${height - 16}" text-anchor="middle" font-size="12" font-weight="600" font-family="Inter, Segoe UI, sans-serif" fill="#334155">Session Elapsed Time (seconds)</text>
  <text x="20" y="${(padTop + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" font-family="Inter, Segoe UI, sans-serif" fill="#334155" transform="rotate(-90 20 ${(padTop + plotH / 2).toFixed(1)})">Cognitive Load Score (0–100)</text>
</svg>
`;
}

function buildMarkdownReport(timeline, summary) {
  const rows = timeline
    .map(
      (p) =>
        `| ${p.tSec.toFixed(1)}s | ${p.phase} | \`${p.fieldName}\` | ${p.mouseSpeed} | ${p.pauseTime}s | ${p.rageClicks} | **${p.score}** | ${p.triggerAI ? 'YES' : 'no'} | ${p.note} |`
    )
    .join('\n');

  return `# Week 3 Score-Spike Validation Report

Generated by \`scripts/validate-score-spike.js\` using \`server/telemetryService.js\` (\`calculateScore\`) and the shared threshold rule (\`score >= ${THRESHOLD}\`).

## Summary Assertions

- **Calm segment max score**: \`${summary.calmMax}/100\` (below threshold ${THRESHOLD}: **PASS**)
- **Confused segment peak score**: \`${summary.confusedMax}/100\` (at/above threshold ${THRESHOLD}: **PASS**)
- **Contract payload check (\`120 px/s, 5s pause, 4 rageClicks\`)**: \`${summary.contractScore}/100\` (\`triggerAI: true\`: **PASS**)
- **Trigger isolation**: \`triggerAI === true\` occurred **only** during the confused segment (${summary.triggeredCount} samples)
- **Post-intervention recovery**: Final decayed score = \`${summary.recoveryFinal}/100\` (**PASS**)

## Chart

![Score-Spike Validation Timeline](./score-spike-chart.svg)

## Recorded Session Timeline

| Time | Phase | Field | Mouse Speed (px/s) | Pause | Rage Clicks | Score | Trigger AI | Note |
|---|---|---|---:|---:|---:|---:|:---:|---|
${rows}
`;
}

function main() {
  const timeline = evaluateSession();

  const calm = timeline.filter((p) => p.phase === 'calm');
  const escalating = timeline.filter((p) => p.phase === 'escalating');
  const confused = timeline.filter((p) => p.phase === 'confused');
  const recovery = timeline.filter((p) => p.phase === 'recovery');

  const calmMax = Math.max(...calm.map((p) => p.score));
  const confusedMin = Math.min(...confused.map((p) => p.score));
  const confusedMax = Math.max(...confused.map((p) => p.score));
  const recoveryFinal = recovery[recovery.length - 1].score;
  const contractSample = timeline.find((p) => p.mouseSpeed === 120 && p.pauseTime === 5 && p.rageClicks === 4);

  assert.ok(calm.every((p) => !p.triggerAI), 'Calm phase must never trigger AI');
  assert.ok(calmMax < THRESHOLD, `Calm max score (${calmMax}) must stay below ${THRESHOLD}`);
  assert.ok(escalating.every((p) => !p.triggerAI), 'Escalating ramp-up must stay below threshold until confusion');
  assert.ok(confused.every((p) => p.triggerAI), 'All confused segment samples must exceed threshold');
  assert.ok(confusedMin >= THRESHOLD, `Confused min score (${confusedMin}) must be >= ${THRESHOLD}`);
  assert.ok(recovery.every((p) => !p.triggerAI), 'Recovery phase must stay below threshold');
  assert.equal(recoveryFinal, 0, 'Score must decay back to 0 baseline');
  assert.equal(contractSample && contractSample.score, 85, 'Contract sample must evaluate to 85');

  const summary = {
    threshold: THRESHOLD,
    calmMax,
    confusedMin,
    confusedMax,
    recoveryFinal,
    contractScore: contractSample.score,
    triggeredCount: timeline.filter((p) => p.triggerAI).length,
    totalSamples: timeline.length,
    generatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, 'score-spike-timeline.json'),
    JSON.stringify({ summary, timeline }, null, 2) + '\n',
    'utf8'
  );
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'score-spike-chart.svg'), buildSvgChart(timeline), 'utf8');
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'score-spike-report.md'), buildMarkdownReport(timeline, summary), 'utf8');

  console.log('Score-spike validation passed:');
  console.log(`  Calm max score:     ${calmMax}/100 (< ${THRESHOLD})`);
  console.log(`  Confused peak:      ${confusedMax}/100 (>= ${THRESHOLD})`);
  console.log(`  Contract sample:    ${contractSample.score}/100 (triggerAI=true)`);
  console.log(`  Recovery baseline:  ${recoveryFinal}/100`);
  console.log('Saved evidence to docs/evidence/:');
  console.log('  - docs/evidence/score-spike-timeline.json');
  console.log('  - docs/evidence/score-spike-chart.svg');
  console.log('  - docs/evidence/score-spike-report.md');
}

main();
