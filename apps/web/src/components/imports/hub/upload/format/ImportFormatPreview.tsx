import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ploutizo/ui/components/table';

type ImportFormatPreviewProps = {
  columns: string[];
  sampleRows: string[][];
};

export const ImportFormatPreview = ({
  columns,
  sampleRows,
}: ImportFormatPreviewProps) => {
  if (sampleRows.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table>
        <TableCaption className="sr-only">CSV preview</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sampleRows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {columns.map((column, columnIndex) => (
                <TableCell key={`${rowIndex}-${column}`}>
                  {row[columnIndex] ?? ''}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
