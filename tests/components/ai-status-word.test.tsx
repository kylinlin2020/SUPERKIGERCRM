import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { crmText, renderCrm } from '../helpers/crm-client.js';

// The word saying where an AI suggestion stands, beside the chip's name on a
// record's page. It reads in the full primary on the chip's tint, which keeps
// it above 3:1 in light and dark; a lighter primary fell below it.

const { AiStatusWord } =
  await import('../../client/components/crm/ai-status-word.js');
const { text } = await crmText();

describe('an AI chip status word', () => {
  it.each(['accepted', 'ignored', 'waiting'])(
    'shows %s in the full primary, never a faded one',
    async (status) => {
      // A status without a word of its own falls back to its default value,
      // which a strict render would refuse.
      await renderCrm(<AiStatusWord status={status} />, {
        strictTranslations: status === 'accepted',
      });
      // A status without a word of its own reads as done.
      const word = await screen.findByText(
        status === 'accepted'
          ? text('aiChip.status.accepted')
          : text('aiChip.status.done'),
      );
      expect(word.classList.contains('text-primary')).toBe(true);
      expect(word.className).not.toMatch(/text-primary\/\d+/);
    },
  );

  it('shows a failure in the destructive colour', async () => {
    await renderCrm(<AiStatusWord status='failed' />);
    const word = await screen.findByText(text('aiChip.status.failed'));
    expect(word.classList.contains('text-destructive')).toBe(true);
  });
});
