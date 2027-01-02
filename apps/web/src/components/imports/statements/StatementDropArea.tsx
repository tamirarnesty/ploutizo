import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { Input } from '@ploutizo/ui/components/input';
import { Text } from '@ploutizo/ui/components/text';
import { cn } from '@ploutizo/ui/lib/utils';
import type { DragEvent, RefObject } from 'react';

interface StatementDropAreaProps {
  /** Before the first import it is tall, and the only thing on the page. */
  isFirst: boolean;
  uploadRef: RefObject<HTMLButtonElement | null>;
  onFiles: (files: File[]) => void;
}

/** Drop a file here, or choose one with the button, which is all a phone gets. */
export const StatementDropArea = ({
  isFirst,
  uploadRef,
  onFiles,
}: StatementDropAreaProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const title = isFirst
    ? 'Drop your first card statement here'
    : 'Drop a card statement here';
  const hint = 'A CSV file from your bank';

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <div
      className={cn(
        'flex items-center gap-4 transition-[padding,border-color,background-color] max-md:flex-col md:rounded-xl md:border md:border-dashed md:p-5',
        isFirst && 'md:min-h-80 md:flex-col md:justify-center md:text-center',
        isDragging && 'md:border-ring md:bg-muted/50 md:py-12'
      )}
      onDragOver={handleDragOver}
      onDragLeave={(event) => {
        // Crossing onto something inside the area isn't leaving it.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
          return;
        }
        setIsDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        onFiles([...event.dataTransfer.files]);
      }}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border text-muted-foreground max-md:hidden">
        <Upload className="size-4" aria-hidden="true" />
      </span>
      <div className={cn('min-w-0', !isFirst && 'flex-1 max-md:hidden')}>
        <Text className="font-medium max-md:hidden">
          {isDragging ? 'Drop it to import it' : title}
        </Text>
        <Text variant="body-sm" className="text-muted-foreground">
          {hint}
        </Text>
      </div>
      <Input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        hidden
        aria-label="Card statement"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // So choosing the same file again counts as a change.
          event.target.value = '';
        }}
      />
      <Button
        ref={uploadRef}
        type="button"
        className="max-md:order-first max-md:h-11 max-md:w-full"
        onClick={() => inputRef.current?.click()}
      >
        <Upload aria-hidden="true" />
        Upload files
      </Button>
    </div>
  );
};
