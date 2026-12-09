# .github/workflows/qa-test.yml
name: AuraGen Complete QA & Invariant Pipeline

on:
  push:
    branches: [ main, Member-04 ]
  pull_request:
    branches: [ main ]

jobs:
  qa-suite:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Setup Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - name: Install Node.js Dependencies
        run: |
          npm ci
          npm --prefix ai ci

      - name: Run AI Unit & Security Tests
        run: npm run test:ai

      - name: Run Backend Server Tests
        run: npm run test:server

      - name: Run Frontend Jest Component & Hook Tests
        run: npm test

      - name: Run Score-Spike Validation
        run: npm run validate:score-spike

      - name: Run Real Module Cross-Team Tests
        run: node --test Integration_Testing/test_real_modules.test.js

      - name: Run Master Invariant & Benchmark Suite
        run: python run_auragen_suite.py

      - name: Production Build Verification
        run: npm run build

      - name: Archive Test Evidence Artifacts
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: auragen-qa-deliverables
          path: |
            Test_Logs/
            Test_Cases/*.xlsx
            Performance_Evaluation/
            Screenshots/
            docs/evidence/