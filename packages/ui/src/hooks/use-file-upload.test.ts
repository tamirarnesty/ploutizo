// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFileUpload } from './use-file-upload';

const csv = (name: string) => new File(['a'], name, { type: 'text/csv' });

describe('choosing files', () => {
  it('starts a file over when it is chosen again', () => {
    const { result } = renderHook(() => useFileUpload({ multiple: true }));
    act(() => result.current[1].addFiles([csv('nov.csv'), csv('dec.csv')]));
    const [first] = result.current[0].files;

    act(() => result.current[1].addFiles([csv('nov.csv')]));

    const { files } = result.current[0];
    expect(files.map(({ file }) => file.name)).toEqual(['dec.csv', 'nov.csv']);
    expect(files.map(({ id }) => id)).not.toContain(first.id);
  });
});
