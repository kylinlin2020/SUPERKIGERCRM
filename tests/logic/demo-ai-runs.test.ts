// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  demoContent,
  demoLanguages,
} from '../../server/providers/crm/demo-content/index.js';

// The month of AI work the demo's team records carry (ai-runs-*.ts): each
// run names a lead or deal the content has, one run a record, in the past
// month, decided or waiting as a card can be; its answer keeps no id of the
// records it was run on, and the dates it names are placeholders the import
// renders.

const placeholders = /\{\{(date|iso):(-?\d+)\}\}/gu;

describe('demo AI runs', () => {
  for (const language of demoLanguages)
    it(`name the content's records in ${language}`, () => {
      const content = demoContent(language);
      const { leads, opportunities, tasks } = content.aiRuns;
      expect(leads.length).toBeGreaterThan(10);
      expect(opportunities.length).toBeGreaterThan(10);
      expect(tasks.length).toBeGreaterThan(5);
      for (const run of [...leads, ...opportunities, ...tasks]) {
        expect(run.day).toBeGreaterThanOrEqual(-30);
        expect(run.day).toBeLessThanOrEqual(0);
        expect(['pending', 'accepted', 'dismissed']).toContain(run.status);
        const text = JSON.stringify(run.result);
        expect(text).not.toMatch(/"(taskId|ownerId|contactId)":"/u);
        expect(text.replace(placeholders, '')).not.toContain('{{');
        for (const [, , offset] of text.matchAll(placeholders))
          expect(Math.abs(Number(offset))).toBeLessThan(120);
      }
      for (const run of leads)
        expect(run.index).toBeLessThan(content.leads.length);
      for (const run of opportunities)
        expect(run.index).toBeLessThan(content.deals.length);
      for (const run of tasks)
        expect(run.index).toBeLessThan(
          run.record === 'leads' ? content.leads.length : content.deals.length,
        );
      expect(new Set(leads.map((run) => run.index)).size).toBe(leads.length);
      expect(new Set(opportunities.map((run) => run.index)).size).toBe(
        opportunities.length,
      );
      expect(
        new Set(tasks.map((run) => `${run.record} ${run.index} ${run.nth}`))
          .size,
      ).toBe(tasks.length);
      expect(content.aiRuns.formatDay(12, 2)).toMatch(/12|December/u);
    });
});
