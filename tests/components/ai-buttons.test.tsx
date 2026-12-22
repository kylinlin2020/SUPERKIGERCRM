import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderCrm } from '../helpers/crm-client.js';

// The buttons asking the AI to work on a card or its chip: without a model
// they stay, greyed, their hover saying why, and asking nothing.

const { RunButton, RerunButton } =
  await import('../../client/components/crm/ai-buttons.js');

const reason = '还没有配置 AI 模型，请联系管理员。';
// The buttons in the CRM's Chinese, as a Chinese reader has them.
const render = (ui: ReactElement) => renderCrm(ui, { locale: 'zh-CN' });

describe('a button asking the AI', () => {
  it('runs it the first time when there is a model', async () => {
    const ask = vi.fn();
    await render(
      <RunButton asks busy={false} onAsk={ask}>
        运行 线索跟进
      </RunButton>,
    );
    const button = await screen.findByRole('button', { name: '运行 线索跟进' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    await userEvent.click(button);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('stays greyed without a model, its hover saying why', async () => {
    const ask = vi.fn();
    await render(
      <RunButton asks={false} busy={false} onAsk={ask}>
        运行 线索跟进
      </RunButton>,
    );
    const button = await screen.findByRole('button', { name: '运行 线索跟进' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(button);
    expect(ask).not.toHaveBeenCalled();
    await userEvent.hover(button);
    expect(await screen.findByText(reason)).toBeTruthy();
  });

  it('runs it again at the chip, or says why it cannot', async () => {
    const ask = vi.fn();
    const { unmount } = await render(
      <RerunButton
        asks
        busy={false}
        onAsk={ask}
        label='重新运行线索跟进'
        hint='重新运行线索跟进'
      />,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: '重新运行线索跟进' }),
    );
    expect(ask).toHaveBeenCalledOnce();
    unmount();

    await render(
      <RerunButton
        asks={false}
        busy={false}
        onAsk={ask}
        label='重新运行线索跟进'
        hint='重新运行线索跟进'
      />,
    );
    const again = await screen.findByRole('button', {
      name: '重新运行线索跟进',
    });
    expect(again.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(again);
    expect(ask).toHaveBeenCalledOnce();
    await userEvent.hover(again);
    expect(await screen.findByText(reason)).toBeTruthy();
  });
});
