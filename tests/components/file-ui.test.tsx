import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import {
  FileList,
  type FileRecord,
} from '../../client/extensions/nocobase-file-component-ui/index.js';
import { FilePreviewContent } from '../../client/extensions/nocobase-file-component-ui/components/previewers/file-preview-content.js';
import enUS from '../../client/locales/en-US.js';
import zhCN from '../../client/locales/zh-CN.js';

const image: FileRecord = {
  id: 'photo',
  filename: 'photo.png',
  ext: 'png',
  mimeType: 'image/png',
  size: 12,
  createdAt: '2026-10-27T00:00:00Z',
  updatedAt: '2026-10-27T00:00:00Z',
  contentUrl: '/main/api/files/photo/content',
};

it('renders a Markdown attachment on demand without fetching remote images', async () => {
  const runtime = await createTestI18nRuntime({
    application: { namespace: 'crm', resources: enUS },
    locale: 'en-US',
  });
  render(
    <TestI18nProvider runtime={runtime}>
      <FilePreviewContent
        file={{
          ...image,
          filename: 'note.md',
          ext: 'md',
          mimeType: 'text/markdown',
        }}
        kind='markdown'
        url='blob:note'
        text={'# Summary\n\n![chart](https://example.org/chart.png)'}
      />
    </TestI18nProvider>,
  );
  expect(await screen.findByRole('heading', { name: 'Summary' })).toBeVisible();
  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    'https://example.org/chart.png',
  );
  expect(screen.queryByRole('img')).toBeNull();
});

it('offers SVG files for download without loading them as thumbnails', async () => {
  const runtime = await createTestI18nRuntime({
    application: { namespace: 'crm', resources: enUS },
    locale: 'en-US',
  });
  const svg = {
    ...image,
    id: 'graphic',
    filename: 'graphic.svg',
    ext: 'svg',
    mimeType: 'image/svg+xml',
    contentUrl: '/main/api/files/graphic/content',
  };
  const download = vi.fn();
  render(
    <TestI18nProvider runtime={runtime}>
      <FileList files={[svg, image]} onDownload={download} />
    </TestI18nProvider>,
  );
  expect(screen.getByRole('img')).toHaveAttribute('alt', image.filename);
  await userEvent.click(
    screen.getByRole('button', { name: 'Download: graphic.svg' }),
  );
  expect(download).toHaveBeenCalledWith(svg);
});

it.each([
  { locale: 'en-US', resources: enUS },
  { locale: 'zh-CN', resources: zhCN },
])(
  'preserves custom downloads from the image preview and its failure fallback in $locale',
  async ({ locale, resources }) => {
    const runtime = await createTestI18nRuntime({
      application: { namespace: 'crm', resources },
      locale,
    });
    const download = vi.fn();
    const preview = vi.fn();
    render(
      <TestI18nProvider runtime={runtime}>
        <FileList files={[image]} onDownload={download} onPreview={preview} />
      </TestI18nProvider>,
    );
    const text = resources.fileUi;
    await userEvent.click(
      screen.getByRole('button', {
        name: `${text['files.preview']}: photo.png`,
      }),
    );
    expect(preview).toHaveBeenCalledWith(image);
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.click(
      dialog.getByRole('button', {
        name: `${text['files.download']}: photo.png`,
      }),
    );
    expect(download).toHaveBeenCalledWith(image);
    download.mockClear();
    fireEvent.error(dialog.getByRole('img', { name: 'photo.png' }));
    expect(dialog.getByText(text['files.imageFailed'])).toBeInTheDocument();
    await userEvent.click(
      dialog.getByRole('button', { name: text['files.downloadFile'] }),
    );
    expect(download).toHaveBeenCalledWith(image);
  },
);
