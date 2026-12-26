import { Badge } from '@ploutizo/ui/components/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@ploutizo/ui/components/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ploutizo/ui/components/table';
import { Text } from '@ploutizo/ui/components/text';
import {
  INTERNAL_IMPORT_FORMAT_RULES,
  INTERNAL_IMPORT_OPTIONAL_COLUMNS,
  INTERNAL_IMPORT_REQUIRED_COLUMNS,
} from '@ploutizo/types';

interface ImportGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ImportGuideDialog = ({
  open,
  onOpenChange,
}: ImportGuideDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-lg sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>CSV import guide</DialogTitle>
        <DialogDescription>
          Format statement rows as a normalized Ploutizo CSV before uploading.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 text-sm">
        <section className="space-y-2">
          <Text variant="body-sm" className="font-medium">
            Required columns
          </Text>
          <div className="flex flex-wrap gap-2">
            {INTERNAL_IMPORT_REQUIRED_COLUMNS.map((column) => (
              <Badge key={column} variant="outline">
                {column}
              </Badge>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <Text variant="body-sm" className="font-medium">
            Optional columns
          </Text>
          <div className="flex flex-wrap gap-2">
            {INTERNAL_IMPORT_OPTIONAL_COLUMNS.map((column) => (
              <Badge key={column} variant="secondary">
                {column}
              </Badge>
            ))}
          </div>
        </section>

        <div className="overflow-hidden rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">Field</TableHead>
                <TableHead>Rule</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {INTERNAL_IMPORT_FORMAT_RULES.map(([field, rule]) => (
                <TableRow key={field}>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {field}
                  </TableCell>
                  <TableCell className="whitespace-normal">{rule}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </DialogContent>
  </Dialog>
);
