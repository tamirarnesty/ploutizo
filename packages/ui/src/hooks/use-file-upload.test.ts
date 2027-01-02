// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFileUpload } from './use-file-upload';

const csv = (name: string) => new File(['a'], name, { type: 'text/csv' });

describe('choosing files', () => {
  it('keeps every file, one chosen again included', () => {
    const { result } = renderHook(() => useFileUpload({ multiple: true }));
    act(() => result.current[1].addFiles([csv('nov.csv'), csv('dec.csv')]));
    act(() => result.current[1].addFiles([csv('nov.csv')]));

    const { files } = result.current[0];
    expect(files.map(({ file }) => file.name)).toEqual([
      'nov.csv',
      'dec.csv',
      'nov.csv',
    ]);
    expect(new Set(files.map(({ id }) => id)).size).toBe(3);
  });
});
