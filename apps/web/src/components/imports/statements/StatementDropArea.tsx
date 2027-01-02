import { Upload } from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { Input } from '@ploutizo/ui/components/input';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@ploutizo/ui/components/item';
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
}: StatementDropAreaProps) => (
  <Item
    className={cn(
      'gap-4 transition-[padding,border-color,background-color] max-md:flex-col max-md:border-0 max-md:p-0 md:rounded-xl md:border-dashed md:border-border md:p-5',
      isFirst && 'md:min-h-80 md:flex-col md:justify-center md:text-center',
      isDragging && 'md:border-ring md:bg-muted/50 md:py-12'
    )}
    onDragEnter={upload.handleDragEnter}
    onDragLeave={upload.handleDragLeave}
    onDragOver={upload.handleDragOver}
    onDrop={upload.handleDrop}
  >
    <ItemMedia
      variant="icon"
      className="size-10 self-center! rounded-full border text-muted-foreground max-md:hidden"
    >
      <Upload aria-hidden="true" />
    </ItemMedia>
    <ItemContent
      className={cn(isFirst ? 'flex-none items-center' : 'max-md:hidden')}
    >
      <ItemTitle className="max-md:hidden">
        {isDragging ? 'Drop to upload' : 'Drop card statements here'}
      </ItemTitle>
      <ItemDescription>CSV files from your bank</ItemDescription>
    </ItemContent>
    <Input
      {...upload.getInputProps({
        accept: '.csv,text/csv',
        multiple: false,
        hidden: true,
        'aria-label': 'Card statement',
      })}
    />
    <ItemActions className="max-md:order-first max-md:w-full">
      <Button
        ref={uploadRef}
        type="button"
        className="max-md:h-11 max-md:w-full"
        onClick={upload.openFileDialog}
      >
        <Upload aria-hidden="true" />
        Upload files
      </Button>
    </ItemActions>
  </Item>
);
