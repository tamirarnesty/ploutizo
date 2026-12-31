import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@ploutizo/ui/components/button-variants';
import { Text } from '@ploutizo/ui/components/text';

const ART_404 = ` ██╗  ██╗  ██████╗  ██╗  ██╗
 ██║  ██║ ██╔═══██╗ ██║  ██║
 ███████║ ██║   ██║ ███████║
 ╚════██║ ██║   ██║ ╚════██║
      ██║ ╚██████╔╝      ██║
      ╚═╝  ╚═════╝       ╚═╝`;

export const NotFound = () => {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-lg flex-col items-center">
        {/* Art block */}
        <pre
          aria-hidden="true"
          className="mb-6 font-mono text-xs leading-[1.15] text-muted-foreground opacity-40 select-none"
        >
          {ART_404}
        </pre>

        {/* Heading + subtext */}
        <div className="mb-8 space-y-2 text-center">
          <Text as="h1" variant="h1">
            Page not found
          </Text>
          <Text variant="body-sm" className="text-muted-foreground">
            Check the address, or go to the dashboard.
          </Text>
        </div>

        {/* Action buttons */}
        <div className="flex justify-center gap-2">
          <Link to="/dashboard" className={buttonVariants()}>
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
};
