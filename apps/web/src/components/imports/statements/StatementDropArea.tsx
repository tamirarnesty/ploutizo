import { Upload } from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { Input } from '@ploutizo/ui/components/input';
import { Text } from '@ploutizo/ui/components/text';
import { cn } from '@ploutizo/ui/lib/utils';
import type { FileUploadActions } from '@ploutizo/ui/hooks/use-file-upload';
import type { RefObject } from 'react';

interface StatementDropAreaProps {
  /** Before the first import it is tall, and the only thing on the page. */
  isFirst: boolean;
  uploadRef: RefObject<HTMLButtonElement | null>;
  isDragging: boolean;
  upload: FileUploadActions;
}

/** Drop a file here, or choose one with the button, which is all a phone gets. */
export const StatementDropArea = ({
  isFirst,
  uploadRef,
  isDragging,
  upload,
}: StatementDropAreaProps) => {
  return (
    <div
      className={cn(
        'flex items-center gap-4 transition-[padding,border-color,background-color] max-md:flex-col md:rounded-xl md:border md:border-dashed md:p-5',
        isFirst && 'md:min-h-80 md:flex-col md:justify-center md:text-center',
        isDragging && 'md:border-ring md:bg-muted/50 md:py-12'
      )}
      onDragEnter={upload.handleDragEnter}
      onDragLeave={upload.handleDragLeave}
      onDragOver={upload.handleDragOver}
      onDrop={upload.handleDrop}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border text-muted-foreground max-md:hidden">
        <Upload className="size-4" aria-hidden="true" />
      </span>
      <div className={cn('min-w-0', !isFirst && 'flex-1 max-md:hidden')}>
        <Text className="font-medium max-md:hidden">
          {isDragging ? 'Drop to upload' : 'Drop card statements here'}
        </Text>
        <Text variant="body-sm" className="text-muted-foreground">
          CSV files from your bank
        </Text>
      </div>
      <Input
        {...upload.getInputProps({
          accept: '.csv,text/csv',
          multiple: false,
          hidden: true,
          'aria-label': 'Card statement',
        })}
      />
      <Button
        ref={uploadRef}
        type="button"
        className="max-md:order-first max-md:h-11 max-md:w-full"
        onClick={upload.openFileDialog}
      >
        <Upload aria-hidden="true" />
        Upload files
      </Button>
    </div>
  );
};
