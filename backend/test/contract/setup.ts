import { afterEach, expect } from 'vitest';
import { takeViolations } from './responses.js';

// Every test fails if a response it received differs from openapi.yaml (see test/app.ts).
afterEach(() => {
  expect(takeViolations(), 'responses that differ from openapi.yaml').toEqual([]);
});
